import { extractAssetIds } from "../../storage/cleanup-assets";
import { notifyDescriptionMentions } from "../notify-description-mentions";
import { and, eq, inArray, isNull } from "drizzle-orm";
import { HTTPException } from "hono/http-exception";
import db from "../../database";
import {
  assetTable,
  columnTable,
  customFieldDefinitionTable,
  customFieldValueTable,
  taskRelationTable,
  taskTable,
} from "../../database/schema";
import createActivities from "../../activity/controllers/create-activities";
import {
  findNewHiddenPicks,
  isChoiceType,
  readHiddenOptions,
  readOptions,
} from "../../custom-field/choice-options";
import { publishEvent } from "../../events";
import {
  assertAssignableUser,
  getProjectWorkspaceId,
} from "../../utils/assert-assignable-user";
import { loadTaskAssignees } from "../assignees/load-task-assignees";
import { normalizeAssigneeIds } from "../assignees/next-assignee-ids";
import { insertCoAssignees } from "../assignees/write-task-assignees";
import type { TaskRecurrence } from "../recurrence/schema";
import {
  assertRequiredCustomFields,
  assertValidTaskStatus,
  isCustomFieldValueEmpty,
} from "../validate-task-fields";
import { claimTaskNumber } from "./claim-task-numbers";
import { nextTaskPosition } from "./next-task-position";
import { dueDateResolver } from "./resolve-due-date";

type CustomFieldInput = {
  fieldId: string;
  value: string;
};

function deduplicateCustomFields(
  customFields?: CustomFieldInput[],
): CustomFieldInput[] | undefined {
  if (!customFields) {
    return undefined;
  }

  const fieldsById = new Map<string, CustomFieldInput>();

  for (const customField of customFields) {
    fieldsById.set(customField.fieldId, customField);
  }

  return Array.from(fieldsById.values());
}

async function createTask({
  projectId,
  currentUserId,
  userId,
  assigneeIds,
  title,
  status,
  startDate,
  dueDate,
  dueDateTimeZone,
  description,
  priority,
  recurrence,
  customFields,
  draftAssetIds,
  parentTaskId,
  creationId,
}: {
  projectId: string;
  currentUserId: string;
  userId?: string;
  assigneeIds?: string[];
  title: string;
  status: string;
  startDate?: Date;
  dueDate?: Date | null;
  dueDateTimeZone?: string | null;
  description?: string;
  priority?: string;
  recurrence?: TaskRecurrence;
  customFields?: CustomFieldInput[];
  draftAssetIds?: string[];
  parentTaskId?: string;
  creationId?: string;
}) {
  const resolvedDueDate = dueDateResolver(
    dueDate ?? null,
    dueDateTimeZone,
  )(startDate ?? null);
  const resolvedStatus = status || "to-do";
  const resolvedPriority = priority || "no-priority";
  const normalizedCustomFields = deduplicateCustomFields(customFields);

  const normalizedAssigneeIds = normalizeAssigneeIds(
    assigneeIds ?? (userId ? [userId] : []),
  );

  await assertValidTaskStatus(resolvedStatus, projectId);

  const allFields = await db
    .select()
    .from(customFieldDefinitionTable)
    .where(eq(customFieldDefinitionTable.projectId, projectId));

  for (const input of normalizedCustomFields ?? []) {
    const field = allFields.find((candidate) => candidate.id === input.fieldId);
    if (!field || !isChoiceType(field.type)) continue;
    const hidden = readHiddenOptions(
      field.hiddenOptions,
      readOptions(field.options),
    );
    if (findNewHiddenPicks(input.value, null, field.type, hidden).length > 0) {
      throw new HTTPException(400, {
        message: `Custom field "${field.name}" has a hidden option selected.`,
      });
    }
  }

  const mergedCustomFields: CustomFieldInput[] = normalizedCustomFields ?? [];
  const providedFieldIds = new Set(mergedCustomFields.map((f) => f.fieldId));

  for (const field of allFields) {
    if (
      !providedFieldIds.has(field.id) &&
      field.required &&
      field.defaultValue != null &&
      !isCustomFieldValueEmpty(
        field.defaultValue,
        field.type as
          | "number"
          | "boolean"
          | "date"
          | "dropdown"
          | "multiselect",
      )
    ) {
      mergedCustomFields.push({
        fieldId: field.id,
        value: field.defaultValue,
      });
    }
  }

  await assertRequiredCustomFields(projectId, mergedCustomFields);

  if (normalizedAssigneeIds.length > 0) {
    const assigneeWorkspaceId = await getProjectWorkspaceId(projectId);
    for (const id of normalizedAssigneeIds)
      await assertAssignableUser(id, assigneeWorkspaceId, projectId);
  }

  const column = await db.query.columnTable.findFirst({
    where: and(
      eq(columnTable.projectId, projectId),
      eq(columnTable.slug, resolvedStatus),
    ),
  });
  // A rule would never fire on a task that starts out completed.
  if (recurrence && column?.isFinal)
    throw new HTTPException(400, {
      message: "Create the task in an open column to make it repeat",
    });

  const { createdTask, workspaceId, relation, assignees } =
    await db.transaction(async (tx) => {
      const taskNumber = await claimTaskNumber(projectId, tx);
      const workspaceId = await getProjectWorkspaceId(projectId, tx);
      if (parentTaskId) {
        const [parent] = await tx
          .select({ id: taskTable.id })
          .from(taskTable)
          .where(
            and(
              eq(taskTable.id, parentTaskId),
              eq(taskTable.projectId, projectId),
            ),
          )
          .for("share");
        if (!parent) {
          throw new HTTPException(400, {
            message: "Parent task is unavailable in this project",
          });
        }
      }
      const nextPosition = await nextTaskPosition(
        tx,
        projectId,
        resolvedStatus,
        column?.id ?? null,
      );

      const [task] = await tx
        .insert(taskTable)
        .values({
          id: creationId,
          projectId,
          userId: normalizedAssigneeIds[0] ?? null,
          title: title || "",
          status: resolvedStatus,
          columnId: column?.id ?? null,
          startDate: startDate || null,
          dueDate: resolvedDueDate,
          dueDateTimeZone,
          description: description || "",
          priority: resolvedPriority,
          recurrence: recurrence ?? null,
          number: taskNumber,
          position: nextPosition,
        })
        .onConflictDoNothing({ target: taskTable.id })
        .returning();

      if (!task) {
        throw new HTTPException(409, {
          message: "The supplied creation ID is already in use",
        });
      }

      await insertCoAssignees(tx, new Map([[task.id, normalizedAssigneeIds]]));
      const assignees =
        (await loadTaskAssignees(tx, [task.id])).get(task.id) ?? [];

      if (draftAssetIds?.length) {
        const referenced = extractAssetIds(description);
        const ids = [...new Set(draftAssetIds)].filter((id) =>
          referenced.has(id),
        );
        if (ids.length) {
          const claimed = await tx
            .update(assetTable)
            .set({
              taskId: task.id,
              surface: "description",
              workspaceId,
            })
            .where(
              and(
                inArray(assetTable.id, ids),
                eq(assetTable.projectId, projectId),
                eq(assetTable.createdBy, currentUserId),
                eq(assetTable.surface, "draft"),
                isNull(assetTable.taskId),
              ),
            )
            .returning({ id: assetTable.id });
          if (claimed.length !== ids.length)
            throw new HTTPException(400, {
              message:
                "Some staged uploads are unavailable or belong to another owner/project",
            });
        }
      }

      if (mergedCustomFields.length) {
        await tx.insert(customFieldValueTable).values(
          mergedCustomFields.map(({ fieldId, value }) => ({
            taskId: task.id,
            fieldId,
            value: value.trim(),
          })),
        );
      }

      if (currentUserId) {
        await createActivities(
          [
            {
              taskId: task.id,
              type: "created",
              userId: currentUserId,
              content: null,
              eventData: {},
            },
          ],
          tx,
        );
      }

      const [relation] = parentTaskId
        ? await tx
            .insert(taskRelationTable)
            .values({
              sourceTaskId: parentTaskId,
              targetTaskId: task.id,
              relationType: "subtask",
            })
            .returning()
        : [];
      return { createdTask: task, workspaceId, relation, assignees };
    });

  await publishEvent("task.created", {
    ...createdTask,
    workspaceId,
    taskId: createdTask.id,
    userId: createdTask.userId ?? "",
    currentUserId: currentUserId,
    type: "created",
    content: null,
  });

  if (relation) {
    await publishEvent("task-relation.created", {
      ...relation,
      taskId: relation.sourceTaskId,
      projectId,
      userId: currentUserId,
    });
  }

  await notifyDescriptionMentions({
    task: createdTask,
    previousDescription: null,
    description: createdTask.description,
    mentionerId: currentUserId,
  });

  return {
    ...createdTask,
    assigneeName: assignees[0]?.name,
    assignees,
  };
}

export default createTask;
