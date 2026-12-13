import { eq } from "drizzle-orm";
import { HTTPException } from "hono/http-exception";
import { projectTable, taskTable } from "../database/schema";
import { projectAccessCondition } from "../project-access/project-access-condition";
import type { LabelTransaction } from "./with-label-transaction";

export async function lockLabelTask(
  tx: LabelTransaction,
  taskId: string,
  userId: string,
  workspaceId?: string,
) {
  // Keep the task and its project in the authorized workspace through commit.
  const [task] = await tx
    .select({
      id: taskTable.id,
      projectId: taskTable.projectId,
      workspaceId: projectTable.workspaceId,
      allowed: projectAccessCondition(userId, taskTable.projectId),
    })
    .from(taskTable)
    .innerJoin(projectTable, eq(taskTable.projectId, projectTable.id))
    .where(eq(taskTable.id, taskId))
    .for("share");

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
