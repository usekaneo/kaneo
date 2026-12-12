import { and, eq } from "drizzle-orm";
import { HTTPException } from "hono/http-exception";
import db from "../../database";
import { activityTable, taskTable } from "../../database/schema";
import { publishEvent } from "../../events";
import { deleteOrphanedAssets } from "../../storage/cleanup-assets";

async function deleteComment(userId: string, id: string) {
  const [existing] = await db
    .select({
      id: activityTable.id,
      content: activityTable.content,
      taskId: activityTable.taskId,
    })
    .from(activityTable)
    .where(
      and(
        eq(activityTable.id, id),
        eq(activityTable.userId, userId),
        eq(activityTable.type, "comment"),
      ),
    )
    .limit(1);

  if (!existing) {
    throw new HTTPException(404, {
      message: "Comment not found or you are not the author",
    });
  }

  const { deletedComment, projectId } = await db.transaction(async (tx) => {
    // Same lock as the description edits: the comment row goes away and the
    // assets it held are queued in one step.
    const [task] = await tx
      .select({ projectId: taskTable.projectId })
      .from(taskTable)
      .where(eq(taskTable.id, existing.taskId))
      .for("update");

    const [row] = await tx
      .delete(activityTable)
      .where(
        and(
          eq(activityTable.id, id),
          eq(activityTable.userId, userId),
          eq(activityTable.type, "comment"),
        ),
      )
      .returning();

    if (!row) {
      throw new HTTPException(404, {
        message: "Comment not found or you are not the author",
      });
    }

    await deleteOrphanedAssets(tx, existing.content, null, {
      taskId: existing.taskId,
    });

    return { deletedComment: row, projectId: task?.projectId };
  });

  if (projectId) {
    await publishEvent("comment.deleted", {
      ...deletedComment,
      projectId,
      userId,
    });
  }

  return deletedComment;
}

export default deleteComment;
