import { eq } from "drizzle-orm";
import { HTTPException } from "hono/http-exception";
import { withLockedTask } from "./with-locked-task";
import { taskTable } from "../../database/schema";
import { publishEvent } from "../../events";
import { publishTaskMutation } from "./task-mutation-effects";
import {
  resolveCompletedBeforeArchive,
  resolveTaskStatusColumn,
} from "./resolve-task-status-column";

async function updateTaskStatus({
  id,
  status,
  currentUserId,
}: {
  id: string;
  status: string;
  currentUserId: string;
}) {
  const {
    before: existingTask,
    after: updatedTask,
    workspaceId,
  } = await withLockedTask(id, async (tx, existingTask) => {
    const columnId = await resolveTaskStatusColumn(
      tx,
      existingTask.projectId,
      status,
    );
    const completedBeforeArchive = await resolveCompletedBeforeArchive(
      tx,
      existingTask.projectId,
      existingTask.status,
      status,
    );

    const [updatedTask] = await tx
      .update(taskTable)
      .set({
        status,
        columnId,
        ...(completedBeforeArchive !== undefined
          ? { completedBeforeArchive }
          : {}),
      })
      .where(eq(taskTable.id, id))
      .returning();

    if (!updatedTask) {
      throw new HTTPException(500, {
        message: "Failed to update task status",
      });
    }

    return updatedTask;
  });

  await publishTaskMutation(existingTask, updatedTask, currentUserId, {
    workspaceId,
    fields: ["status"],
  });

  if (
    existingTask.status === updatedTask.status &&
    existingTask.columnId !== updatedTask.columnId
  )
    await publishEvent("task.updated", {
      taskId: updatedTask.id,
      projectId: updatedTask.projectId,
      userId: currentUserId,
    });

  return updatedTask;
}

export default updateTaskStatus;
