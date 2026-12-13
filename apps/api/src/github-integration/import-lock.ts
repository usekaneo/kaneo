import { HTTPException } from "hono/http-exception";
import type { PoolClient } from "pg";
import { getDatabasePool } from "../database";
import {
  releaseSessionLock,
  reserveSessionLock,
} from "../database/session-lock-budget";

export const MAX_GITHUB_IMPORTS_IN_FLIGHT = 2;
const LOCK_NAMESPACE = 773623;
let active = 0;

export function githubImportBusy() {
  return new HTTPException(429, {
    res: new Response("GitHub import is busy; retry this request", {
      status: 429,
      headers: { "Retry-After": "1" },
    }),
  });
}

/** Session locks span awaited provider calls without holding a SQL transaction. */
export async function withGithubImportLock<T>(
  id: string,
  run: () => Promise<T>,
): Promise<T> {
  if (active >= MAX_GITHUB_IMPORTS_IN_FLIGHT || !reserveSessionLock())
    throw githubImportBusy();
  active++;
  let client: PoolClient | undefined;
  let slot: number | undefined;
  let importLocked = false;
  let releaseError: Error | undefined;
  try {
    client = await getDatabasePool().connect();
    for (
      let candidate = 0;
      candidate < MAX_GITHUB_IMPORTS_IN_FLIGHT;
      candidate++
    ) {
      const { rows } = await client.query(
        "SELECT pg_try_advisory_lock($1::int, $2::int) AS acquired",
        [LOCK_NAMESPACE, candidate],
      );
      if (rows[0]?.acquired) {
        slot = candidate;
        break;
      }
    }
    if (slot === undefined) throw githubImportBusy();
    const { rows } = await client.query(
      "SELECT pg_try_advisory_lock(hashtextextended($1, 0)) AS acquired",
      [`github-import:${id}`],
    );
    importLocked = rows[0]?.acquired === true;
    if (!importLocked) throw githubImportBusy();
    return await run();
  } finally {
    if (client) {
      try {
        if (importLocked)
          await client.query(
            "SELECT pg_advisory_unlock(hashtextextended($1, 0))",
            [`github-import:${id}`],
          );
        if (slot !== undefined)
          await client.query("SELECT pg_advisory_unlock($1::int, $2::int)", [
            LOCK_NAMESPACE,
            slot,
          ]);
      } catch (error) {
        // Destroy a connection whose lock release was not confirmed.
        releaseError =
          error instanceof Error
            ? error
            : new Error("Import lock release failed");
      }
      client.release(releaseError);
    }
    releaseSessionLock();
    active--;
  }
}
