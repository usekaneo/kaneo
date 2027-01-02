import { and, eq, getTableColumns } from "drizzle-orm";
import { HTTPException } from "hono/http-exception";
import db from "../../database";
import { projectTable, taskTable } from "../../database/schema";
import { publishEvent } from "../../events";
import { findInaccessibleProjectIds } from "../../project-access/find-inaccessible-project-ids";
import { changeTaskAssignees } from "../assignees/change-task-assignees";
import { validateAndParseDate } from "../../utils/validate-dates";
import type { z } from "../../openapi";
import { boardDescription, descriptionDeferred } from "../description-pages";
import { parseDueDate } from "../parse-due-date";
import type { patchTaskBody } from "../schema";
import { lockTaskUpdateAccess } from "./lock-task-update-access";
import { dueDateResolver } from "./resolve-due-date";
import { resolveTaskEditColumn } from "./resolve-task-edit-column";
import {
  publishTaskMutation,
  recordTaskMutation,
} from "./task-mutation-effects";

export async function patchTask(
  id: string,
  workspaceId: string,
  actorId: string,
  input: z.infer<typeof patchTaskBody>,
) {
  const {
    startDate,
    dueDate,
    dueDateTimeZone,
    userId,
    assigneeIds,
    ...fields
  } = input;
  const due =
    dueDate !== undefined || dueDateTimeZone !== undefined
      ? parseDueDate(dueDate, dueDateTimeZone)
      : undefined;
  const changes = {
    ...fields,
    startDate:
      typeof startDate === "string"
        ? validateAndParseDate(startDate, "startDate")
        : startDate,
    dueDate: due?.dueDate,
    dueDateTimeZone: due?.dueDateTimeZone,
    columnId: undefined as string | null | undefined,
  };

  const assigneeChange = assigneeIds
    ? { replace: assigneeIds }
    : userId !== undefined
      ? { single: userId }
      : undefined;

  const datesOnly = Object.keys(input).every(
    (field) =>
      field === "startDate" ||
      field === "dueDate" ||
      field === "dueDateTimeZone",
  );
  // Date-only edits never change the description. Use the same projection on
  // both snapshots so deferring a large value cannot signal a text change.
  const columns = datesOnly
    ? {
        ...getTableColumns(taskTable),
        description: boardDescription,
        descriptionDeferred,
      }
    : getTableColumns(taskTable);
  const { before, after, assignees } = await db.transaction(async (tx) => {
    await lockTaskUpdateAccess(tx, workspaceId, actorId);
    // Lock the project before the task, matching the order used by moves.
    const [project] = await tx
      .select({ id: projectTable.id, workspaceId: projectTable.workspaceId })
      .from(projectTable)
      .innerJoin(taskTable, eq(taskTable.projectId, projectTable.id))
      .where(eq(taskTable.id, id))
      .for("share", { of: projectTable });
    if (!project) throw new HTTPException(404, { message: "Task not found" });
    if (
      project.workspaceId !== workspaceId ||
      (await findInaccessibleProjectIds(actorId, [project.id], tx)).length
    ) {
      throw new HTTPException(403, {
        message: "You don't have access to this project",
      });
    }

    const [before] = await tx
      .select(columns)
      .from(taskTable)
      .where(and(eq(taskTable.id, id), eq(taskTable.projectId, project.id)))
      .for("update");
    if (!before) {
      throw new HTTPException(409, {
        message: "Task changed projects. Try again.",
      });
    }

    if (changes.dueDate !== undefined) {
      changes.dueDate = dueDateResolver(
        changes.dueDate,
        changes.dueDateTimeZone,
      )(changes.startDate === undefined ? before.startDate : changes.startDate);
    } else if (
      changes.startDate &&
      before.dueDate &&
      changes.startDate > before.dueDate
    ) {
      // Start-only edits can move the due instant within the selected day.
      changes.dueDate = dueDateResolver(
        before.dueDate,
        before.dueDateTimeZone,
      )(changes.startDate);
      changes.dueDateTimeZone = before.dueDateTimeZone;
    }
    if (changes.status !== undefined) {
      changes.columnId = await resolveTaskEditColumn(
        tx,
        before,
        changes.status,
      );
    }
    const assignees = assigneeChange
      ? (
          await changeTaskAssignees(
            tx,
            [{ id, projectId: project.id }],
            workspaceId,
            assigneeChange,
          )
        ).get(id)
      : undefined;

    const [after] = await tx
      .update(taskTable)
      // An edit of the assignees alone leaves no column to set here.
      .set({ ...changes, updatedAt: new Date() })
      .where(eq(taskTable.id, id))
      .returning(columns);
    if (!after)
      throw new HTTPException(500, { message: "Failed to update task" });
    await recordTaskMutation(
      tx,
      { ...before, assignees: assignees?.before },
      { ...changes, assignees: assignees?.after },
      actorId,
    );
    return { before, after, assignees };
  });

  await publishTaskMutation(
    { ...before, assignees: assignees?.before },
    { ...after, assignees: assignees?.after },
    actorId,
    { workspaceId },
  );
  await publishEvent("task.updated", {
    taskId: id,
    projectId: after.projectId,
    title: after.title,
    status: after.status,
    userId: actorId,
    ...(datesOnly ? { skipRecurrence: true } : {}),
  });
  return { ...after, ...(assignees && { assignees: assignees.after }) };
}
