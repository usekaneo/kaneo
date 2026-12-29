import { eq } from "drizzle-orm";
import { HTTPException } from "hono/http-exception";
import { instanceGithubAppTable } from "../database/schema";
import type { DbOrTx } from "../project-access/db-or-tx";
import { isGithubAppSetByEnv } from "./is-github-app-set-by-env";
import {
  INSTANCE_GITHUB_APP_ID,
  type SavedGithubApp,
} from "./read-saved-github-app";

/**
 * An installation belongs to one App. Lock the App a repository was verified
 * with, so removing it waits and then also pauses this connection.
 */
export async function assertGithubAppUnchanged(
  verifiedWith: SavedGithubApp | null,
  tx: DbOrTx,
) {
  if (isGithubAppSetByEnv()) return;
  const [current] = await tx
    .select({ appId: instanceGithubAppTable.appId })
    .from(instanceGithubAppTable)
    .where(eq(instanceGithubAppTable.id, INSTANCE_GITHUB_APP_ID))
    .for("share");
  if (current?.appId === verifiedWith?.appId) return;
  throw new HTTPException(409, {
    message: "The GitHub App changed. Reload and try again.",
  });
}
