import { eq } from "drizzle-orm";
import { HTTPException } from "hono/http-exception";
import { dueDateResolver } from "./resolve-due-date";
import db from "../../database";
import { getProjectWorkspaceId } from "../../utils/assert-assignable-user";
import { taskTable } from "../../database/schema";
import {
  publishTaskMutation,
  recordTaskMutation,
} from "./task-mutation-effects";

async function updateTaskDueDate({
  id,
  dueDate: input,
  dueDateTimeZone,
  currentUserId,
}: {
  id: string;
  dueDate: Date | null;
  dueDateTimeZone?: string;
  currentUserId: string;
}) {
  let existingTask = await db.query.taskTable.findFirst({
    where: eq(taskTable.id, id),
  });

  if (!existingTask) {
    throw new HTTPException(404, {
      message: "Task not found",
    });
  }

  const { updatedTask, workspaceId } = await db.transaction(async (tx) => {
    const [locked] = await tx
      .select()
      .from(taskTable)
      .where(eq(taskTable.id, id))
      .for("update");
    if (!locked) throw new HTTPException(404, { message: "Task not found" });
    const dueDate = dueDateResolver(input, dueDateTimeZone)(locked.startDate);
    existingTask = locked;
    const workspaceId = await getProjectWorkspaceId(locked.projectId, tx);

    const [task] = await tx
      .update(taskTable)
      .set({ dueDate: dueDate || null })
      .where(eq(taskTable.id, id))
      .returning();
    if (task)
      await recordTaskMutation(tx, existingTask, { dueDate }, currentUserId);
    return { updatedTask: task, workspaceId };
  });

  if (!updatedTask) {
    throw new HTTPException(500, {
      message: "Failed to update task due date",
    });
  }

  await publishTaskMutation(existingTask, updatedTask, currentUserId, {
    workspaceId,
    fields: ["dueDate"],
  });

  return updatedTask;
}

export default updateTaskDueDate;
