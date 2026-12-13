import { and, eq } from "drizzle-orm";
import { HTTPException } from "hono/http-exception";
import db from "../../database";
import { activityTable, assetTable, taskTable } from "../../database/schema";
import { scheduleOrphanedAssetCleanup } from "../../storage/cleanup-assets";

export function mutateComment(
  userId: string,
  id: string,
  content: string | null,
) {
  const authoredComment = and(
    eq(activityTable.id, id),
    eq(activityTable.userId, userId),
    eq(activityTable.type, "comment"),
  );
  return db.transaction(async (tx) => {
    const [before] = await tx
      .select({
        taskId: taskTable.id,
        projectId: taskTable.projectId,
        content: activityTable.content,
      })
      .from(taskTable)
      .innerJoin(activityTable, eq(activityTable.taskId, taskTable.id))
      .where(authoredComment)
      .for("update");
    if (!before) {
      throw new HTTPException(404, {
        message: "Comment not found or you are not the author",
      });
    }

    // An activity FK cascades on delete, even if the description still uses
    // this file. Let the same delayed reference check handle attached rows.
    const detached =
      content === null
        ? await tx
            .update(assetTable)
            .set({ activityId: null })
            .where(
              and(
                eq(assetTable.taskId, before.taskId),
                eq(assetTable.activityId, id),
              ),
            )
            .returning({ id: assetTable.id })
        : [];
    const [activity] =
      content === null
        ? await tx.delete(activityTable).where(authoredComment).returning()
        : await tx
            .update(activityTable)
            .set({ content })
            .where(authoredComment)
            .returning();
    if (!activity) {
      throw new HTTPException(404, {
        message: "Comment not found or you are not the author",
      });
    }

    await scheduleOrphanedAssetCleanup(
      tx,
      before.taskId,
      before.content,
      content,
      detached.map((asset) => asset.id),
    );
    return { activity, projectId: before.projectId };
  });
}
