import { eq } from "drizzle-orm";
import { HTTPException } from "hono/http-exception";
import db from "../../database";
import { projectTable, taskTable } from "../../database/schema";
import { findInaccessibleProjectIds } from "../../project-access/find-inaccessible-project-ids";
import { loadTaskAssignees } from "../../task/assignees/load-task-assignees";
import { lockTaskUpdateAccess } from "../../task/controllers/lock-task-update-access";
import { announceComment } from "./announce-comment";
import { insertComment } from "./insert-comment";

async function createComment(
  taskId: string,
  userId: string,
  content: string,
  options?: {
    external?: { userName: string; source: string };
    workspaceId?: string;
  },
) {
  const { external, workspaceId } = options ?? {};
  const { task, activity, user } = await db.transaction(async (tx) => {
    if (workspaceId) await lockTaskUpdateAccess(tx, workspaceId, userId);
    // Lock the project first, as project and task moves do. The comment and
    // its event must use the same scope even when a move is waiting.
    const [task] = await tx
      .select({
        projectId: taskTable.projectId,
        title: taskTable.title,
        workspaceId: projectTable.workspaceId,
      })
      .from(projectTable)
      .innerJoin(taskTable, eq(taskTable.projectId, projectTable.id))
      .where(eq(taskTable.id, taskId))
      .for("share", { of: [projectTable, taskTable] });
    if (!task || (workspaceId && task.workspaceId !== workspaceId)) {
      throw new HTTPException(404, { message: "Task not found" });
    }
    if (
      workspaceId &&
      (await findInaccessibleProjectIds(userId, [task.projectId], tx)).length
    ) {
      throw new HTTPException(403, {
        message: "You don't have access to this project",
      });
    }

    const inserted = await insertComment(tx, {
      taskId,
      userId,
      content,
      external,
    });

    const assignees = await loadTaskAssignees(tx, [taskId]);
    return {
      task: { ...task, assignees: assignees.get(taskId) ?? [] },
      ...inserted,
    };
  });

  await announceComment({ task, activity, user, userId, content });

  return activity;
}

export default createComment;
