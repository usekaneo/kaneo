import { and, eq, inArray } from "drizzle-orm";
import db from "../../database";
import { accountTable } from "../../database/schema";
import type { SavedGithubApp } from "../../instance-github/read-saved-github-app";

/** Whether this person's GitHub account is linked, through this App. */
export async function hasLinkedCurrentApp(userId: string, app: SavedGithubApp) {
  if (app.linkedAccountIds.length === 0) return false;
  const [account] = await db
    .select({ id: accountTable.id })
    .from(accountTable)
    .where(
      and(
        eq(accountTable.userId, userId),
        eq(accountTable.providerId, "github"),
        inArray(accountTable.id, app.linkedAccountIds),
      ),
    )
    .limit(1);
  return account !== undefined;
}
