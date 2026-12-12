import { and, eq } from "drizzle-orm";
import { HTTPException } from "hono/http-exception";
import db from "../../database";
import { activityTable, taskTable } from "../../database/schema";
import { publishEvent } from "../../events";
import { deleteOrphanedAssets } from "../../storage/cleanup-assets";

async function updateComment(userId: string, id: string, content: string) {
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

  const { updated, projectId } = await db.transaction(async (tx) => {
    // Hold the task row while the old content is compared and the asset rows
    // are dropped, so a parallel edit cannot bring the same asset back.
    const [task] = await tx
      .select({ projectId: taskTable.projectId })
      .from(taskTable)
      .where(eq(taskTable.id, existing.taskId))
      .for("update");

    const [row] = await tx
      .update(activityTable)
      .set({ content })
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

    await deleteOrphanedAssets(tx, existing.content, content, {
      taskId: existing.taskId,
    });

    return { updated: row, projectId: task?.projectId };
  });

  if (projectId) {
    await publishEvent("comment.updated", {
      ...updated,
      projectId,
      userId,
    });
  }

  return updated;
}

export default updateComment;
