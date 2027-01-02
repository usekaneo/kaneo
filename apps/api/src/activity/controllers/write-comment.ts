import { and, eq } from "drizzle-orm";
import { HTTPException } from "hono/http-exception";
import type db from "../../database";
import { activityTable, assetTable } from "../../database/schema";
import { scheduleOrphanedAssetCleanup } from "../../storage/cleanup-assets";

type Transaction = Parameters<Parameters<typeof db.transaction>[0]>[0];

export const authoredComment = (id: string, userId: string) =>
  and(
    eq(activityTable.id, id),
    eq(activityTable.userId, userId),
    eq(activityTable.type, "comment"),
  );

/** Null content deletes. The caller has authorized and locked the task. */
export async function writeComment(
  tx: Transaction,
  {
    id,
    userId,
    taskId,
    before,
    content,
  }: {
    id: string;
    userId: string;
    taskId: string;
    before: string | null;
    content: string | null;
  },
) {
  // An activity FK cascades on delete, even if the description still uses
  // this file. Let the same delayed reference check handle attached rows.
  const detached =
    content === null
      ? await tx
          .update(assetTable)
          .set({ activityId: null })
          .where(
            and(eq(assetTable.taskId, taskId), eq(assetTable.activityId, id)),
          )
          .returning({ id: assetTable.id })
      : [];
  const authored = authoredComment(id, userId);
  const [activity] =
    content === null
      ? await tx.delete(activityTable).where(authored).returning()
      : await tx
          .update(activityTable)
          .set({ content })
          .where(authored)
          .returning();
  if (!activity) {
    throw new HTTPException(404, {
      message: "Comment not found or you are not the author",
    });
  }

  await scheduleOrphanedAssetCleanup(
    tx,
    taskId,
    before,
    content,
    detached.map((asset) => asset.id),
  );
  return activity;
}
