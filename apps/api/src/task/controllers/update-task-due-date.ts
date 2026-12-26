import { eq } from "drizzle-orm";
import { HTTPException } from "hono/http-exception";
import { dueDateResolver } from "./resolve-due-date";
import { withLockedTask } from "./with-locked-task";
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
  dueDateTimeZone?: string | null;
  currentUserId: string;
}) {
  const { before, after, workspaceId } = await withLockedTask(
    id,
    async (tx, locked) => {
      const changes = {
        dueDate: dueDateResolver(input, dueDateTimeZone)(locked.startDate),
        dueDateTimeZone: dueDateTimeZone ?? null,
      };

      const [task] = await tx
        .update(taskTable)
        .set(changes)
        .where(eq(taskTable.id, id))
        .returning();
      if (!task) {
        throw new HTTPException(500, {
          message: "Failed to update task due date",
        });
      }
      await recordTaskMutation(tx, locked, changes, currentUserId);
      return task;
    },
  );

  await publishTaskMutation(before, after, currentUserId, {
    workspaceId,
    fields: ["dueDate"],
  });

  return after;
}

export default updateTaskDueDate;
