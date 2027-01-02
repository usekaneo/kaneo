import { and, eq, getTableColumns, sql } from "drizzle-orm";
import { HTTPException } from "hono/http-exception";
import db from "../../database";
import { projectTable, taskTable } from "../../database/schema";
import { publishEvent } from "../../events";
import {
  publishTaskMutation,
  recordTaskMutation,
} from "./task-mutation-effects";
import { changeTaskAssignees } from "../assignees/change-task-assignees";
import { boardDescription, descriptionDeferred } from "../description-pages";
import { resolveTaskEditColumn } from "./resolve-task-edit-column";
import { dueDateResolver } from "./resolve-due-date";
import { assertTaskPosition } from "./next-task-position";

type UpdateTaskInput = {
  id: string;
  title: string;
  status: string;
  startDate?: Date;
  dueDate?: Date | null;
  dueDateTimeZone?: string | null;
  projectId: string;
  description?: string;
  priority: string;
  position: number;
  userId?: string;
  currentUserId?: string;
};

async function updateTask({
  id,
  title,
  status,
  startDate,
  dueDate: inputDueDate,
  dueDateTimeZone: inputZone,
  projectId,
  description,
  priority,
  position,
  userId,
  currentUserId,
}: UpdateTaskInput) {
  assertTaskPosition(position);

  let [existingTask] = await db
    .select({
      id: taskTable.id,
      title: taskTable.title,
      priority: taskTable.priority,
      userId: taskTable.userId,
      dueDate: taskTable.dueDate,
      dueDateTimeZone: taskTable.dueDateTimeZone,
      description:
        description === undefined ? sql<null>`null` : taskTable.description,
      status: taskTable.status,
      position: taskTable.position,
      projectId: taskTable.projectId,
    })
    .from(taskTable)
    .where(eq(taskTable.id, id))
    .limit(1);

  if (!existingTask) {
    throw new HTTPException(404, {
      message: "Task not found",
    });
  }

  if (projectId !== existingTask.projectId) {
    throw new HTTPException(400, {
      message: "Use the task move endpoint to move tasks between projects",
    });
  }

  const initialPosition = existingTask.position;
  const initialStatus = existingTask.status;
  const { updatedTask, workspaceId, assignees } = await db.transaction(
    async (tx) => {
      const [project] = await tx
        .select({ workspaceId: projectTable.workspaceId })
        .from(projectTable)
        .where(eq(projectTable.id, projectId))
        .for("update");
      if (!project)
        throw new HTTPException(404, { message: "Project not found" });
      const [locked] = await tx
        .select({
          id: taskTable.id,
          title: taskTable.title,
          priority: taskTable.priority,
          userId: taskTable.userId,
          dueDate: taskTable.dueDate,
          dueDateTimeZone: taskTable.dueDateTimeZone,
          description:
            description === undefined ? sql<null>`null` : taskTable.description,
          status: taskTable.status,
          columnId: taskTable.columnId,
          position: taskTable.position,
          projectId: taskTable.projectId,
        })
        .from(taskTable)
        .where(and(eq(taskTable.id, id), eq(taskTable.projectId, projectId)))
        .for("update");
      if (!locked)
        throw new HTTPException(409, {
          message: "Task changed projects; retry the update",
        });
      if (
        locked.position !== initialPosition ||
        locked.status !== initialStatus
      )
        throw new HTTPException(409, {
          message: "Task order changed; refresh before updating",
        });
      existingTask = locked;
      const columnId = await resolveTaskEditColumn(tx, locked, status);
      // Older clients send the saved timestamp even on unrelated edits.
      const dueDateTimeZone =
        inputZone === undefined &&
        inputDueDate &&
        inputDueDate.getTime() === locked.dueDate?.getTime()
          ? locked.dueDateTimeZone
          : (inputZone ?? null);
      const dueDate = dueDateResolver(
        inputDueDate ?? null,
        dueDateTimeZone,
      )(startDate ?? null);

      const assignees = (
        await changeTaskAssignees(tx, [locked], project.workspaceId, {
          single: userId ?? null,
        })
      ).get(id) ?? { before: [], after: [] };

      const [task] = await tx
        .update(taskTable)
        .set({
          title,
          status,
          columnId,
          startDate: startDate || null,
          dueDate,
          dueDateTimeZone,
          projectId,
          description,
          priority,
          position,
        })
        .where(and(eq(taskTable.id, id), eq(taskTable.projectId, projectId)))
        .returning({
          ...getTableColumns(taskTable),
          description: boardDescription,
          descriptionDeferred,
        });
      if (task)
        await recordTaskMutation(
          tx,
          { ...existingTask, assignees: assignees.before },
          {
            title,
            status,
            priority,
            description,
            assignees: assignees.after,
            dueDate,
            dueDateTimeZone,
          },
          currentUserId,
        );
      return { updatedTask: task, workspaceId: project.workspaceId, assignees };
    },
  );

  if (!updatedTask) {
    throw new HTTPException(500, {
      message: "Failed to update task",
    });
  }

  await publishTaskMutation(
    {
      ...existingTask,
      assignees: assignees.before,
      description:
        description === undefined ? undefined : existingTask.description,
    },
    {
      ...updatedTask,
      assignees: assignees.after,
      description: description ?? updatedTask.description,
    },
    currentUserId,
    { workspaceId },
  );

  await publishEvent("task.updated", {
    taskId: updatedTask.id,
    projectId: updatedTask.projectId,
    title: updatedTask.title,
    status: updatedTask.status,
    userId: currentUserId,
  });

  return { ...updatedTask, assignees: assignees.after };
}

export default updateTask;
