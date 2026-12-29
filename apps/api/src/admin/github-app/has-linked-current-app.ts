import { and, eq, gte } from "drizzle-orm";
import db from "../../database";
import { accountTable } from "../../database/schema";
import type { SavedGithubApp } from "../../instance-github/read-saved-github-app";

/**
 * Linking after the App was created proves its credentials work. better-auth
 * updates the account each time someone links it again.
 */
export async function hasLinkedCurrentApp(userId: string, app: SavedGithubApp) {
  const [account] = await db
    .select({ id: accountTable.id })
    .from(accountTable)
    .where(
      and(
        eq(accountTable.userId, userId),
        eq(accountTable.providerId, "github"),
        gte(accountTable.updatedAt, app.createdAt),
      ),
    )
    .limit(1);
  return account !== undefined;
}
