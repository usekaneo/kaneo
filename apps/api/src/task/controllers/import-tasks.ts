import { and, asc, eq } from "drizzle-orm";
import { HTTPException } from "hono/http-exception";
import db from "../../database";
import { columnTable, projectTable, taskTable } from "../../database/schema";
import createActivities from "../../activity/controllers/create-activities";
import { publishEvent } from "../../events";
import { validateAndParseDate } from "../../utils/validate-dates";
import { parseDueDate } from "../parse-due-date";
import { isTimeZone } from "../is-time-zone";
import { dueDateResolver } from "./resolve-due-date";
import { filterUsersWithProjectAccess } from "../../project-access/filter-users-with-project-access";
import {
  NO_PROJECT_ACCESS,
  NOT_ASSIGNABLE,
} from "../../utils/assert-assignable-user";
import { coercePriority, VIRTUAL_STATUSES } from "../validate-task-fields";
import { resolveImportTaskStatus } from "../resolve-import-task-status";
import { claimTaskNumber } from "./claim-task-numbers";
import { nextTaskPosition } from "./next-task-position";
import { resolveImportAssignees } from "../resolve-import-assignees";
import {
  attachImportLabels,
  type ImportTaskLabel,
  loadImportLabelDefinitions,
  requestedImportLabels,
  resolveImportLabels,
} from "../import-task-labels";
import { syncNewTaskLabel } from "../../label/sync-new-task-label";
import { publishEvent as publishLabelEvent } from "../../events";
import { normalizeAssigneeIds } from "../assignees/next-assignee-ids";
import { insertCoAssignees } from "../assignees/write-task-assignees";

type ImportTask = {
  title: string;
  description?: string;
  status: string;
  priority?: string;
  startDate?: string | null;
  dueDate?: string | null;
  dueDateTimeZone?: string | null;
  userId?: string | null;
  assigneeIds?: string[];
  labels?: ImportTaskLabel[];
};

type ImportOptions = {
  canCreateLabel?: boolean;
};

const assigneeReferences = (task: ImportTask) =>
  normalizeAssigneeIds(task.assigneeIds ?? (task.userId ? [task.userId] : []));

async function importTasks(
  projectId: string,
  tasksToImport: ImportTask[],
  currentUserId?: string,
  options: ImportOptions = {},
) {
  const project = await db.query.projectTable.findFirst({
    where: eq(projectTable.id, projectId),
  });

  if (!project) {
    throw new HTTPException(404, {
      message: "Project not found",
    });
  }

  const assignees = await resolveImportAssignees(
    [...new Set(tasksToImport.flatMap(assigneeReferences))],
    project.workspaceId,
  );
  const assignableIds = await filterUsersWithProjectAccess(
    assignees.values(),
    projectId,
  );

  const columns = await db.query.columnTable.findMany({
    where: eq(columnTable.projectId, projectId),
    orderBy: asc(columnTable.position),
  });

  const results = [];

  for (const taskData of tasksToImport) {
    const resolvedAssignees = assigneeReferences(taskData).map((reference) =>
      assignees.get(reference),
    );
    const invalidAssignee = resolvedAssignees.findIndex(
      (id) => !id || !assignableIds.has(id),
    );

    if (invalidAssignee !== -1) {
      results.push({
        success: false,
        error: resolvedAssignees[invalidAssignee]
          ? NO_PROJECT_ACCESS
          : NOT_ASSIGNABLE,
        task: taskData,
      });
      continue;
    }
    // An ID and an email address can name the same person.
    const assigneeIds = normalizeAssigneeIds(
      resolvedAssignees.flatMap((id) => id ?? []),
    );

    if (!taskData.title.trim()) {
      results.push({
        success: false,
        error: "Task title cannot be empty",
        task: taskData,
      });
      continue;
    }

    let startDate: Date | null;
    let due: ReturnType<typeof parseDueDate>;
    try {
      if (
        taskData.dueDateTimeZone != null &&
        !isTimeZone(taskData.dueDateTimeZone)
      ) {
        throw new HTTPException(400, { message: "Unknown dueDateTimeZone" });
      }
      startDate = taskData.startDate
        ? validateAndParseDate(taskData.startDate, "startDate")
        : null;
      due = parseDueDate(taskData.dueDate || null, taskData.dueDateTimeZone);
      due.dueDate = dueDateResolver(
        due.dueDate,
        due.dueDateTimeZone,
      )(startDate);
    } catch (error) {
      if (!(error instanceof HTTPException) || error.status !== 400)
        throw error;
      results.push({ success: false, error: error.message, task: taskData });
      continue;
    }

    try {
      const resolved = resolveImportTaskStatus(taskData.status, columns);
      if ("error" in resolved) {
        results.push({ success: false, error: resolved.error, task: taskData });
        continue;
      }
      const { status: resolvedStatus, warning: statusWarning } = resolved;
      const { priority, warning: priorityWarning } = coercePriority(
        taskData.priority || "low",
      );
      const warnings = [statusWarning, priorityWarning].filter(Boolean);
      const requested = requestedImportLabels(taskData.labels ?? []);

      const createdTask = await db.transaction(async (tx) => {
        const taskNumber = await claimTaskNumber(projectId, tx);
        // Recheck the snapshot's column and retain it until the insert commits.
        const [column] = await tx
          .select({ id: columnTable.id })
          .from(columnTable)
          .where(
            and(
              eq(columnTable.projectId, projectId),
              eq(columnTable.slug, resolvedStatus),
            ),
          )
          .limit(1)
          .for("key share");
        const status =
          column ||
          VIRTUAL_STATUSES.some((virtual) => virtual === resolvedStatus)
            ? resolvedStatus
            : "planned";
        if (status !== resolvedStatus) {
          warnings.push(
            `Status "${resolvedStatus}" no longer has a column. Mapped to "planned".`,
          );
        }
        const position = await nextTaskPosition(
          tx,
          projectId,
          status,
          column?.id ?? null,
        );

        const [task] = await tx
          .insert(taskTable)
          .values({
            projectId,
            userId: assigneeIds[0] ?? null,
            title: taskData.title,
            status,
            columnId: column?.id ?? null,
            startDate,
            ...due,
            description: taskData.description || "",
            priority,
            number: taskNumber,
            position,
          })
          .returning();

        if (task)
          await insertCoAssignees(tx, new Map([[task.id, assigneeIds]]));

        if (task && currentUserId) {
          await createActivities(
            [
              {
                taskId: task.id,
                type: "create",
                userId: currentUserId,
                content: "imported the task",
                eventData: {},
              },
            ],
            tx,
          );
        }

        const attached = [];
        const createdLabelIds = [];
        if (task) {
          const resolved = await resolveImportLabels(
            tx,
            project.workspaceId,
            requested,
            options.canCreateLabel === true,
          );
          for (const label of resolved) {
            if (!label.ok) {
              warnings.push(label.warning);
              continue;
            }
            attached.push(label.definition);
            if (label.created) createdLabelIds.push(label.definition.id);
          }
          if (attached.length) {
            await attachImportLabels(
              tx,
              { id: task.id, workspaceId: project.workspaceId },
              attached,
            );
          }
        }

        return { task, createdLabelIds };
      });

      if (createdTask.task) {
        const task = createdTask.task;
        await publishEvent("task.created", {
          workspaceId: project.workspaceId,
          ...task,
          taskId: task.id,
          userId: task.userId ?? "",
          currentUserId: currentUserId ?? "",
          type: "create",
          content: "imported the task",
        });

        const definitions = await db.transaction((tx) =>
          loadImportLabelDefinitions(
            tx,
            project.workspaceId,
            createdTask.createdLabelIds,
          ),
        );
        const createdLabels = definitions.filter((label) =>
          createdTask.createdLabelIds.includes(label.id),
        );
        if (createdLabels.length) {
          await publishLabelEvent("workspace.labels_updated", {
            workspaceId: project.workspaceId,
          });
          for (const label of createdLabels) {
            syncNewTaskLabel(task.id, label);
          }
        }

        results.push({
          success: true,
          task,
          ...(warnings.length > 0 && { warnings }),
        });
      } else {
        results.push({
          success: false,
          error: "Failed to create task",
          task: taskData,
        });
      }
    } catch (error) {
      if (error instanceof HTTPException) {
        throw error;
      }
      results.push({
        success: false,
        error: error instanceof Error ? error.message : "Unknown error",
        task: taskData,
      });
    }
  }

  return {
    importedAt: new Date().toISOString(),
    project: {
      id: project.id,
      name: project.name,
      slug: project.slug,
    },
    results: {
      total: tasksToImport.length,
      successful: results.filter((r) => r.success).length,
      failed: results.filter((r) => !r.success).length,
      tasks: results,
    },
  };
}

export default importTasks;
