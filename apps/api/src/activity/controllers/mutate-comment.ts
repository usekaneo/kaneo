import { and, eq } from "drizzle-orm";
import { HTTPException } from "hono/http-exception";
import db from "../../database";
import { activityTable, projectTable, taskTable } from "../../database/schema";
import { findInaccessibleProjectIds } from "../../project-access/find-inaccessible-project-ids";
import { lockTaskUpdateAccess } from "../../task/controllers/lock-task-update-access";
import { authoredComment, writeComment } from "./write-comment";

export function mutateComment(
  userId: string,
  id: string,
  content: string | null,
  workspaceId: string,
) {
  const authored = authoredComment(id, userId);
  return db.transaction(async (tx) => {
    await lockTaskUpdateAccess(tx, workspaceId, userId);
    // Keep the project in this workspace and reject a task that moved while
    // this transaction was waiting for its lock.
    const [project] = await tx
      .select({ id: projectTable.id })
      .from(projectTable)
      .innerJoin(taskTable, eq(taskTable.projectId, projectTable.id))
      .innerJoin(activityTable, eq(activityTable.taskId, taskTable.id))
      .where(and(authored, eq(projectTable.workspaceId, workspaceId)))
      .for("share", { of: projectTable });
    if (!project) {
      throw new HTTPException(404, {
        message: "Comment not found or you are not the author",
      });
    }
    if ((await findInaccessibleProjectIds(userId, [project.id], tx)).length) {
      throw new HTTPException(403, {
        message: "You don't have access to this project",
      });
    }
    const [before] = await tx
      .select({
        taskId: taskTable.id,
        projectId: taskTable.projectId,
        content: activityTable.content,
      })
      .from(taskTable)
      .innerJoin(activityTable, eq(activityTable.taskId, taskTable.id))
      .where(and(authored, eq(taskTable.projectId, project.id)))
      .for("update");
    if (!before) {
      throw new HTTPException(404, {
        message: "Comment not found or you are not the author",
      });
    }

    const activity = await writeComment(tx, {
      id,
      userId,
      taskId: before.taskId,
      before: before.content,
      content,
    });
    return { activity, projectId: before.projectId };
  });
}
