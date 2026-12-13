import { and, eq, getTableColumns } from "drizzle-orm";
import { HTTPException } from "hono/http-exception";
import db from "../../database";
import { projectTable, taskTable } from "../../database/schema";
import { publishEvent } from "../../events";
import { findInaccessibleProjectIds } from "../../project-access/find-inaccessible-project-ids";
import {
  validateAndParseDate,
  validateDateRange,
} from "../../utils/validate-dates";
import { boardDescription, descriptionDeferred } from "../description-pages";
import { lockTaskUpdateAccess } from "./lock-task-update-access";

export default async function updateTaskStartDate({
  id,
  workspaceId,
  currentUserId,
  startDate,
}: {
  id: string;
  workspaceId: string;
  currentUserId: string;
  startDate: string | null;
}) {
  const parsed =
    startDate === null ? null : validateAndParseDate(startDate, "startDate");
  const updated = await db.transaction(async (tx) => {
    await lockTaskUpdateAccess(tx, workspaceId, currentUserId);
    // Match the lock order used by moves and recheck the project authorized
    // by the middleware before returning any task data.
    const [project] = await tx
      .select({ id: projectTable.id, workspaceId: projectTable.workspaceId })
      .from(projectTable)
      .innerJoin(taskTable, eq(taskTable.projectId, projectTable.id))
      .where(eq(taskTable.id, id))
      .for("share", { of: projectTable });
    if (!project) throw new HTTPException(404, { message: "Task not found" });
    if (
      project.workspaceId !== workspaceId ||
      (await findInaccessibleProjectIds(currentUserId, [project.id], tx)).length
    ) {
      throw new HTTPException(403, {
        message: "You don't have access to this project",
      });
    }

    const [locked] = await tx
      .select({ dueDate: taskTable.dueDate })
      .from(taskTable)
      .where(and(eq(taskTable.id, id), eq(taskTable.projectId, project.id)))
      .for("update");
    if (!locked)
      throw new HTTPException(409, {
        message: "Task changed projects. Try again.",
      });
    validateDateRange(parsed, locked.dueDate);

    const [task] = await tx
      .update(taskTable)
      .set({ startDate: parsed })
      .where(eq(taskTable.id, id))
      .returning({
        ...getTableColumns(taskTable),
        description: boardDescription,
        descriptionDeferred,
      });
    if (!task)
      throw new HTTPException(500, {
        message: "Failed to update task start date",
      });
    return task;
  });

  await publishEvent("task.start_date_changed", {
    taskId: id,
    projectId: updated.projectId,
    userId: currentUserId,
  });
  return updated;
}
