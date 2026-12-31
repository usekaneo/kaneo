import { asc, inArray, sql } from "drizzle-orm";
import { HTTPException } from "hono/http-exception";
import { projectTable, taskTable } from "../database/schema";
import { projectAccessCondition } from "../project-access/project-access-condition";
import type { LabelTransaction } from "./with-label-transaction";

// The pending-deletion guard locks the task FOR NO KEY UPDATE on insert.
// Take that lock up front so concurrent assignments never upgrade shared
// locks against one another. Only a shared lock is needed on the project.
export function lockLabelTasks(
  tx: LabelTransaction,
  taskIds: string[],
  userId: string,
) {
  const projectId = sql<string>`${taskTable.projectId}`;
  return tx
    .select({
      id: taskTable.id,
      projectId: taskTable.projectId,
      workspaceId: sql<string>`(
        select p.workspace_id from ${projectTable} p
        where p.id = ${projectId} for share
      )`,
      allowed: projectAccessCondition(userId, projectId),
    })
    .from(taskTable)
    .where(inArray(taskTable.id, taskIds))
    .orderBy(asc(taskTable.id))
    .for("no key update");
}

export async function lockLabelTask(
  tx: LabelTransaction,
  taskId: string,
  userId: string,
  workspaceId?: string,
) {
  const [task] = await lockLabelTasks(tx, [taskId], userId);

  if (!task || (workspaceId !== undefined && task.workspaceId !== workspaceId))
    throw new HTTPException(404, { message: "Task not found" });
  if (!task.allowed)
    throw new HTTPException(403, {
      message: "You don't have access to this project",
    });
  return {
    id: task.id,
    projectId: task.projectId,
    workspaceId: task.workspaceId,
  };
}
