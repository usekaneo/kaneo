import { eq } from "drizzle-orm";
import db from "../database";
import { safeErrorCode } from "../admin/system/safe-error-code";
import { projectTable, taskTable } from "../database/schema";
import createNotification from "./controllers/create-notification";

/** Sends one notification to each listed assignee except the actor. */
export async function notifyAssignees({
  taskId,
  assigneeIds,
  actorId,
  type,
  eventData,
}: {
  taskId: string;
  assigneeIds: readonly string[];
  actorId: string | null | undefined;
  type: string;
  eventData: Record<string, unknown>;
}) {
  const recipients = assigneeIds.filter((id) => id !== actorId);
  if (recipients.length === 0) return;
  const [task] = await db
    .select({
      projectId: taskTable.projectId,
      workspaceId: projectTable.workspaceId,
    })
    .from(taskTable)
    .innerJoin(projectTable, eq(taskTable.projectId, projectTable.id))
    .where(eq(taskTable.id, taskId))
    .limit(1);

  for (const userId of recipients) {
    try {
      await createNotification({
        userId,
        type,
        eventData: {
          ...eventData,
          projectId: task?.projectId ?? null,
          workspaceId: task?.workspaceId ?? null,
        },
        resourceId: taskId,
        resourceType: "task",
      });
    } catch (error) {
      // A failed insert carries the task title in its error.
      console.error("Failed to notify assignee", {
        taskId,
        type,
        error: safeErrorCode(error),
      });
    }
  }
}
