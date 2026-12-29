import { eq } from "drizzle-orm";
import db from "../database";
import { instanceGithubAppTable } from "../database/schema";
import type { DbOrTx } from "../project-access/db-or-tx";

export const INSTANCE_GITHUB_APP_ID = "instance";

export type SavedGithubApp = typeof instanceGithubAppTable.$inferSelect;

export async function readSavedGithubApp(
  tx: DbOrTx = db,
): Promise<SavedGithubApp | null> {
  const [row] = await tx
    .select()
    .from(instanceGithubAppTable)
    .where(eq(instanceGithubAppTable.id, INSTANCE_GITHUB_APP_ID))
    .limit(1);
  return row ?? null;
}
