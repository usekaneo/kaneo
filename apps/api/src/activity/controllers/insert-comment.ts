import { eq } from "drizzle-orm";
import { HTTPException } from "hono/http-exception";
import type db from "../../database";
import { activityTable, userTable } from "../../database/schema";
import {
  assertAssetsAvailable,
  extractAssetIds,
} from "../../storage/cleanup-assets";

type Transaction = Parameters<Parameters<typeof db.transaction>[0]>[0];

/** The caller has authorized the writer and locked the task. */
export async function insertComment(
  tx: Transaction,
  {
    taskId,
    userId,
    content,
    external,
  }: {
    taskId: string;
    userId: string;
    content: string;
    external?: { userName: string; source: string };
  },
) {
  await assertAssetsAvailable(tx, taskId, [...extractAssetIds(content)]);
  const [activity] = await tx
    .insert(activityTable)
    .values({
      taskId,
      type: "comment",
      userId,
      content,
      ...(external
        ? {
            externalUserName: external.userName,
            externalSource: external.source,
          }
        : {}),
    })
    .returning();
  if (!activity) {
    throw new HTTPException(500, { message: "Failed to create activity" });
  }

  const [user] = await tx
    .select({ name: userTable.name })
    .from(userTable)
    .where(eq(userTable.id, userId));

  return { activity, user };
}
