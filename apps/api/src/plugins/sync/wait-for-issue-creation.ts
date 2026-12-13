import { setTimeout as delay } from "node:timers/promises";
import { sql } from "drizzle-orm";
import db from "../../database";
import { issueCreationKey } from "./lease";
import { SyncLeaseBusyError } from "./lease-busy-error";

// A footer can be copied. It only identifies a possible in-flight export.
// The importer still checks the exact integration and issue number under lock.
export async function waitForIssueCreation(
  integrationId: string,
  body: string | null,
) {
  if (typeof body !== "string") return;
  const taskId =
    /(?:^|\r?\n\r?\n---\r?\n)<sub>Task: ([\w-]{1,128})<\/sub>\s*$/.exec(
      body,
    )?.[1];
  if (!taskId) return;

  const key = issueCreationKey(integrationId, taskId);
  const deadline = performance.now() + 12_000;
  let backoff = 50;
  for (;;) {
    const pending = await db.execute(sql`
      select 1 from job_lease
      where name = ${key} and expires_at > timezone('UTC', clock_timestamp())
        and not exists (
          select 1 from external_link
          where task_id = ${taskId} and integration_id = ${integrationId}
            and resource_type = 'issue'
        )
    `);
    if (!pending.rowCount) return;
    const remaining = deadline - performance.now();
    if (remaining <= 0) throw new SyncLeaseBusyError();
    await delay(Math.min(backoff, remaining));
    backoff = Math.min(backoff * 2, 500);
  }
}
