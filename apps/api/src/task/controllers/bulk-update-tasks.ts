import { resolveTaskStatusColumn } from "./resolve-task-status-column";
import { queueStorageCleanup } from "../../storage/cleanup-queue";
import { and, asc, eq, inArray, sql } from "drizzle-orm";
import { HTTPException } from "hono/http-exception";
import db from "../../database";
import {
  assetTable,
  labelTable,
  projectTable,
  taskTable,
  userTable,
  taskReminderSentTable,
  workspaceUserTable,
} from "../../database/schema";
import createActivities from "../../activity/controllers/create-activities";
import { validateAndParseDate } from "../../utils/validate-dates";
import { dueDateResolver } from "./resolve-due-date";
import { publishEvent } from "../../events";
import { retryLabelTransaction } from "../../label/retry-label-transaction";
import { removeLabelFromGitea } from "../../plugins/gitea/utils/sync-label-to-gitea";
import { removeLabelFromGitHub } from "../../plugins/github/utils/sync-label-to-github";
import { removeLabelFromGitlab } from "../../plugins/gitlab/utils/sync-label-to-gitlab";
import { assertAssignableUser } from "../../utils/assert-assignable-user";
import { publishTaskMutation } from "./task-mutation-effects";
import {
  selectionChanged,
  type ExpectedColumn,
  lockConfirmedColumn,
} from "./lock-confirmed-column";
import { getSubtaskParentProjects } from "../get-subtask-parent-projects";
import { assertValidPriority } from "../validate-task-fields";

type BulkOperation =
  | "updateStatus"
  | "updatePriority"
  | "updateAssignee"
  | "delete"
  | "addLabel"
  | "removeLabel"
  | "updateDueDate";

async function bulkUpdateTasks({
  taskIds: requestedTaskIds,
  operation,
  value,
  dueDateTimeZone,
  userId,
  expectedColumn,
}: {
  taskIds: string[];
  operation: BulkOperation;
  value?: string | null;
  dueDateTimeZone?: string;
  userId: string;
  expectedColumn?: ExpectedColumn;
}) {
  if (expectedColumn && operation !== "updateStatus")
    throw new HTTPException(400, { message: "Invalid column precondition" });

  const taskIds = expectedColumn
    ? [...new Set(requestedTaskIds)]
    : requestedTaskIds;
  const tasks = await db
    .select({
      id: taskTable.id,
      title: taskTable.title,
      status: taskTable.status,
      priority: taskTable.priority,
      projectId: taskTable.projectId,
      userId: taskTable.userId,
      dueDate: taskTable.dueDate,
      workspaceId: projectTable.workspaceId,
    })
    .from(taskTable)
    .innerJoin(projectTable, eq(taskTable.projectId, projectTable.id))
    .where(
      and(
        sql`${taskTable.id} = ANY(${sql.param(taskIds)}::text[])`,
        expectedColumn && eq(taskTable.projectId, expectedColumn.projectId),
        expectedColumn &&
          eq(projectTable.workspaceId, expectedColumn.workspaceId),
      ),
    );

  if (expectedColumn && tasks.length !== taskIds.length)
    throw selectionChanged();

  if (tasks.length === 0) {
    throw new HTTPException(404, {
      message: "No tasks found",
    });
  }

  const workspaceIds = [...new Set(tasks.map((t) => t.workspaceId))];

  if (workspaceIds.length > 1) {
    throw new HTTPException(400, {
      message: "All tasks must belong to the same workspace",
    });
  }

  const workspaceId = workspaceIds[0];

  if (!workspaceId) {
    throw new HTTPException(400, {
      message: "Could not determine workspace",
    });
  }

  // The guarded path locks and checks the current role in the transaction,
  // including the instance admin role for non-members.
  if (!expectedColumn) {
    const [membership] = await db
      .select({ id: workspaceUserTable.id })
      .from(workspaceUserTable)
      .where(
        and(
          eq(workspaceUserTable.userId, userId),
          eq(workspaceUserTable.workspaceId, workspaceId),
        ),
      )
      .limit(1);

    if (!membership) {
      throw new HTTPException(403, {
        message: "You don't have access to this workspace",
      });
    }
  }

  const foundIds = tasks.map((t) => t.id);
  let updatedCount = 0;

  switch (operation) {
    case "updateStatus": {
      if (!value) {
        throw new HTTPException(400, { message: "Status value is required" });
      }
      const projectIds = [...new Set(tasks.map((t) => t.projectId))];

      const { updatedTasks, beforeById } = await db.transaction(async (tx) => {
        const destinations = new Map<string, string | null>();
        for (const projectId of projectIds) {
          destinations.set(
            projectId,
            expectedColumn
              ? await lockConfirmedColumn(tx, expectedColumn, value, userId)
              : await resolveTaskStatusColumn(tx, projectId, value),
          );
        }
        const before = await tx
          .select({
            id: taskTable.id,
            status: taskTable.status,
            columnId: taskTable.columnId,
          })
          .from(taskTable)
          .where(
            and(
              sql`${taskTable.id} = ANY(${sql.param(foundIds)}::text[])`,
              expectedColumn &&
                eq(taskTable.projectId, expectedColumn.projectId),
            ),
          )
          .orderBy(asc(taskTable.id))
          .for("update");
        if (
          expectedColumn &&
          (before.length !== taskIds.length ||
            before.some((task) =>
              value === "archived"
                ? task.status !== expectedColumn.slug ||
                  (task.columnId !== null &&
                    task.columnId !== expectedColumn.columnId)
                : task.status !== "planned",
            ))
        )
          throw selectionChanged();
        const beforeById = new Map(before.map((task) => [task.id, task]));
        const result: Array<{
          id: string;
          projectId: string;
          status: string;
          title: string;
          userId: string | null;
        }> = [];
        for (const projectId of projectIds) {
          const projectTaskIds = tasks
            .filter((task) => task.projectId === projectId)
            .map((task) => task.id);
          const changed = await tx
            .update(taskTable)
            .set({
              status: value,
              columnId: destinations.get(projectId) ?? null,
            })
            .where(
              and(
                sql`${taskTable.id} = ANY(${sql.param(projectTaskIds)}::text[])`,
                eq(taskTable.projectId, projectId),
              ),
            )
            .returning({
              id: taskTable.id,
              projectId: taskTable.projectId,
              status: taskTable.status,
              title: taskTable.title,
              userId: taskTable.userId,
            });
          if (changed.length !== projectTaskIds.length)
            throw new HTTPException(409, {
              message: "Tasks changed projects; retry the operation",
            });
          const statusActivities = changed.flatMap((updatedTask) => {
            const prior = beforeById.get(updatedTask.id)!;
            return prior.status !== updatedTask.status
              ? [
                  {
                    taskId: updatedTask.id,
                    type: "status_changed",
                    userId,
                    content: null,
                    eventData: {
                      oldStatus: prior.status,
                      newStatus: updatedTask.status,
                    },
                  },
                ]
              : [];
          });
          if (statusActivities.length > 0) {
            await createActivities(statusActivities, tx);
          }
          for (const task of changed) result.push(task);
        }
        return { updatedTasks: result, beforeById };
      });
      updatedCount = updatedTasks.length;
      const parentProjects = await getSubtaskParentProjects(foundIds);
      await publishEvent("subtask-parents.refresh", {
        projects: parentProjects,
      });
      for (const updatedTask of updatedTasks) {
        const before = beforeById.get(updatedTask.id)!;
        await publishTaskMutation(before, updatedTask, userId, {
          workspaceId,
          fields: ["status"],
          skipRelationRefresh: true,

          skipSubtaskParentRefresh: true,
        });
        if (before.status === updatedTask.status)
          await publishEvent("task.updated", {
            taskId: updatedTask.id,
            projectId: updatedTask.projectId,
            userId,
          });
      }
      for (const projectId of projectIds)
        await publishEvent("task-relation.refresh", { projectId, userId });
      break;
    }

    case "updatePriority": {
      if (!value) {
        throw new HTTPException(400, { message: "Priority value is required" });
      }
      assertValidPriority(value);

      const before = await db.transaction(async (tx) => {
        const locked = await tx
          .select({
            id: taskTable.id,
            projectId: taskTable.projectId,
            title: taskTable.title,
            userId: taskTable.userId,
            priority: taskTable.priority,
          })
          .from(taskTable)
          .where(inArray(taskTable.id, foundIds))
          .orderBy(asc(taskTable.id))
          .for("update");
        const originalProjects = new Map(
          tasks.map((task) => [task.id, task.projectId]),
        );
        if (
          locked.length !== foundIds.length ||
          locked.some(
            (task) => task.projectId !== originalProjects.get(task.id),
          )
        )
          throw new HTTPException(409, {
            message: "Tasks changed projects; retry the operation",
          });
        await tx
          .update(taskTable)
          .set({ priority: value })
          .where(inArray(taskTable.id, foundIds));
        const priorityActivities = locked.flatMap((task) =>
          task.priority !== value
            ? [
                {
                  taskId: task.id,
                  type: "priority_changed",
                  userId,
                  content: null,
                  eventData: {
                    oldPriority: task.priority,
                    newPriority: value,
                  },
                },
              ]
            : [],
        );
        if (priorityActivities.length > 0) {
          await createActivities(priorityActivities, tx);
        }
        return locked;
      });
      updatedCount = before.length;
      for (const task of before)
        await publishTaskMutation(
          task,
          {
            ...task,
            priority: value,
          },
          userId,
          { workspaceId, fields: ["priority"] },
        );
      break;
    }

    case "updateAssignee": {
      const assigneeId = value?.trim() || null;

      if (assigneeId) {
        await assertAssignableUser(
          assigneeId,
          workspaceId,
          tasks.map((task) => task.projectId),
        );
      }

      const assignee = assigneeId
        ? await db.query.userTable.findFirst({
            columns: { name: true },
            where: eq(userTable.id, assigneeId),
          })
        : undefined;
      const before = await db.transaction(async (tx) => {
        const locked = await tx
          .select({
            id: taskTable.id,
            projectId: taskTable.projectId,
            title: taskTable.title,
            userId: taskTable.userId,
          })
          .from(taskTable)
          .where(inArray(taskTable.id, foundIds))
          .orderBy(asc(taskTable.id))
          .for("update");
        const originalProjects = new Map(
          tasks.map((task) => [task.id, task.projectId]),
        );
        if (
          locked.length !== foundIds.length ||
          locked.some(
            (task) => task.projectId !== originalProjects.get(task.id),
          )
        )
          throw new HTTPException(409, {
            message: "Tasks changed projects; retry the operation",
          });
        await tx
          .update(taskTable)
          .set({ userId: assigneeId })
          .where(inArray(taskTable.id, foundIds));
        const assigneeActivities = locked.flatMap((task) => {
          if (task.userId === assigneeId) return [];
          return [
            assigneeId
              ? {
                  taskId: task.id,
                  type: "assignee_changed",
                  userId,
                  content: null,
                  eventData: {
                    newAssigneeId: assigneeId,
                    newAssignee: assignee?.name ?? undefined,
                    isSelfAssigned: userId === assigneeId,
                  },
                }
              : {
                  taskId: task.id,
                  type: "unassigned",
                  userId,
                  content: null,
                  eventData: {},
                },
          ];
        });
        if (assigneeActivities.length > 0) {
          await createActivities(assigneeActivities, tx);
        }
        return locked;
      });
      updatedCount = before.length;
      for (const task of before)
        await publishTaskMutation(
          task,
          {
            ...task,
            userId: assigneeId,
          },
          userId,
          {
            workspaceId,
            fields: ["userId"],
            assigneeName: assignee?.name ?? null,
          },
        );
      break;
    }

    case "delete": {
      // Relations cascade away with the children, so capture parents first.
      const parentProjects = await getSubtaskParentProjects(foundIds);
      const result = await db.transaction(async (tx) => {
        const locked = await tx
          .select({ id: taskTable.id, projectId: taskTable.projectId })
          .from(taskTable)
          .where(inArray(taskTable.id, foundIds))
          .orderBy(asc(taskTable.id))
          .for("update");
        const originalProjects = new Map(
          tasks.map((task) => [task.id, task.projectId]),
        );
        if (
          locked.length !== foundIds.length ||
          locked.some(
            (task) => task.projectId !== originalProjects.get(task.id),
          )
        )
          throw new HTTPException(409, {
            message: "Tasks changed projects; retry the operation",
          });
        const assets = await tx
          .select({ objectKey: assetTable.objectKey })
          .from(assetTable)
          .where(inArray(assetTable.taskId, foundIds));
        await queueStorageCleanup(
          tx,
          assets.map((asset) => asset.objectKey),
        );
        return tx.delete(taskTable).where(inArray(taskTable.id, foundIds));
      });

      updatedCount = result.rowCount ?? foundIds.length;

      for (const task of tasks) {
        await publishEvent("task.deleted", {
          workspaceId,
          taskId: task.id,
          projectId: task.projectId,
          userId,
          title: task.title,
        });
      }
      await publishEvent("subtask-parents.refresh", {
        projects: parentProjects,
      });
      break;
    }

    case "addLabel": {
      if (!value) {
        throw new HTTPException(400, { message: "Label ID is required" });
      }

      const assigned = await retryLabelTransaction(
        () =>
          db.transaction(async (tx) => {
            const label = await tx.query.labelTable.findFirst({
              where: eq(labelTable.id, value),
            });

            if (!label) {
              throw new HTTPException(404, { message: "Label not found" });
            }

            if (label.workspaceId && label.workspaceId !== workspaceId) {
              throw new HTTPException(400, {
                message: "Label and tasks must belong to the same workspace",
              });
            }

            const insertedTasks: typeof tasks = [];
            for (const task of [...tasks].sort((a, b) =>
              a.id.localeCompare(b.id),
            )) {
              const [inserted] = await tx
                .insert(labelTable)
                .values({
                  name: label.name,
                  color: label.color,
                  workspaceId: workspaceId,
                  taskId: task.id,
                })
                .onConflictDoNothing({
                  target: [labelTable.taskId, labelTable.name],
                })
                .returning({ id: labelTable.id });
              if (inserted) insertedTasks.push(task);
            }
            return insertedTasks;
          }),
        () =>
          new HTTPException(409, {
            message: "Labels changed concurrently; retry the bulk assignment",
          }),
      );
      updatedCount = assigned.length;
      for (const task of assigned) {
        await publishEvent("task.label_assigned", {
          projectId: task.projectId,
          taskId: task.id,
          userId,
          type: "label_assigned",
        });
      }
      break;
    }

    case "removeLabel": {
      if (!value) {
        throw new HTTPException(400, { message: "Label ID is required" });
      }

      const label = await db.query.labelTable.findFirst({
        where: eq(labelTable.id, value),
      });

      if (!label) {
        throw new HTTPException(404, { message: "Label not found" });
      }

      const deletedLabels = await db
        .delete(labelTable)
        .where(
          and(
            eq(labelTable.workspaceId, workspaceId),
            eq(labelTable.name, label.name),
            inArray(labelTable.taskId, foundIds),
          ),
        )
        .returning();

      updatedCount = deletedLabels.length;

      for (const deletedLabel of deletedLabels) {
        if (!deletedLabel.taskId) continue;

        removeLabelFromGitHub(deletedLabel.taskId, deletedLabel.name).catch(
          (error) => {
            console.error("Failed to remove label from GitHub:", error);
          },
        );
        removeLabelFromGitea(deletedLabel.taskId, deletedLabel.name).catch(
          (error) => {
            console.error("Failed to remove label from Gitea:", error);
          },
        );
        removeLabelFromGitlab(deletedLabel.taskId, deletedLabel.name).catch(
          (error) => {
            console.error("Failed to remove label from GitLab:", error);
          },
        );

        const task = tasks.find((t) => t.id === deletedLabel.taskId);
        if (!task) continue;

        await publishEvent("task.label_unassigned", {
          label: deletedLabel,
          task,
          projectId: task.projectId,
          taskId: deletedLabel.taskId,
          userId,
          type: "label_unassigned",
        });
      }
      break;
    }

    case "updateDueDate": {
      const parsedDate = value ? validateAndParseDate(value, "dueDate") : null;

      const { updatedTasks, beforeById } = await db.transaction(async (tx) => {
        const before = await tx
          .select({
            id: taskTable.id,
            projectId: taskTable.projectId,
            dueDate: taskTable.dueDate,
            startDate: taskTable.startDate,
          })
          .from(taskTable)
          .where(inArray(taskTable.id, foundIds))
          .orderBy(asc(taskTable.id))
          .for("update");
        const originalProjects = new Map(
          tasks.map((task) => [task.id, task.projectId]),
        );
        if (
          before.length !== foundIds.length ||
          before.some(
            (task) => task.projectId !== originalProjects.get(task.id),
          )
        )
          throw new HTTPException(409, {
            message: "Tasks changed projects; retry the operation",
          });
        const resolveDate = dueDateResolver(parsedDate, dueDateTimeZone);
        const beforeById = new Map(before.map((task) => [task.id, task]));
        const changedIds = before
          .filter(
            (task) =>
              task.dueDate?.getTime() !==
              resolveDate(task.startDate)?.getTime(),
          )
          .map((task) => task.id);
        if (changedIds.length)
          await tx
            .delete(taskReminderSentTable)
            .where(inArray(taskReminderSentTable.taskId, changedIds));
        const updatedTasks = await tx
          .update(taskTable)
          .set({
            // All rows passed the calendar check above. Only clamp the rows
            // that start later on the selected day. Clearing stays null.
            dueDate:
              parsedDate && dueDateTimeZone
                ? sql`greatest(${taskTable.startDate}, ${sql.param(parsedDate, taskTable.dueDate)}::timestamp)`
                : parsedDate,
          })
          .where(inArray(taskTable.id, foundIds))
          .returning({
            id: taskTable.id,
            projectId: taskTable.projectId,
            title: taskTable.title,
            dueDate: taskTable.dueDate,
          });
        const dueDateActivities = updatedTasks.flatMap((updatedTask) => {
          const prior = beforeById.get(updatedTask.id)!;
          if (prior.dueDate?.getTime() === updatedTask.dueDate?.getTime()) {
            return [];
          }
          return [
            {
              taskId: updatedTask.id,
              type: "due_date_changed",
              userId,
              content: null,
              eventData: {
                oldDueDate:
                  prior.dueDate instanceof Date
                    ? prior.dueDate.toISOString()
                    : (prior.dueDate ?? null),
                newDueDate:
                  updatedTask.dueDate instanceof Date
                    ? updatedTask.dueDate.toISOString()
                    : (updatedTask.dueDate ?? null),
              },
            },
          ];
        });
        if (dueDateActivities.length > 0) {
          await createActivities(dueDateActivities, tx);
        }
        return { updatedTasks, beforeById };
      });
      updatedCount = updatedTasks.length;
      for (const updatedTask of updatedTasks)
        await publishTaskMutation(
          beforeById.get(updatedTask.id)!,
          updatedTask,
          userId,
          { workspaceId, fields: ["dueDate"] },
        );
      break;
    }

    default: {
      throw new HTTPException(400, {
        message: `Unknown operation "${operation}"`,
      });
    }
  }

  return { success: true, updatedCount };
}

export default bulkUpdateTasks;
