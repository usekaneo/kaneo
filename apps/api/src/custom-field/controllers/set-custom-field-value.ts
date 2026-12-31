import { and, eq, sql } from "drizzle-orm";
import { HTTPException } from "hono/http-exception";
import createActivities from "../../activity/controllers/create-activities";
import db from "../../database";
import {
  customFieldDefinitionTable,
  customFieldValueTable,
  projectTable,
  taskTable,
} from "../../database/schema";
import { publishEvent } from "../../events";
import { projectAccessCondition } from "../../project-access/project-access-condition";
import { lockTaskUpdateAccess } from "../../task/controllers/lock-task-update-access";
import { validateValueChange } from "../validate-value-change";

async function setCustomFieldValue({
  taskId,
  fieldId,
  value,
  userId,
  workspaceId,
}: {
  taskId: string;
  fieldId: string;
  value: string;
  userId: string;
  workspaceId: string;
}) {
  const normalized = value.trim();
  const { result, projectId, changed } = await db.transaction(async (tx) => {
    await lockTaskUpdateAccess(tx, workspaceId, userId);
    // Keep the definition and its project stable through validation and save.
    const [field] = await tx
      .select({
        projectId: projectTable.id,
        name: customFieldDefinitionTable.name,
        type: customFieldDefinitionTable.type,
        required: customFieldDefinitionTable.required,
        options: customFieldDefinitionTable.options,
        hiddenOptions: customFieldDefinitionTable.hiddenOptions,
      })
      .from(projectTable)
      .innerJoin(
        customFieldDefinitionTable,
        eq(customFieldDefinitionTable.projectId, projectTable.id),
      )
      .where(
        and(
          eq(customFieldDefinitionTable.id, fieldId),
          eq(projectTable.workspaceId, workspaceId),
          projectAccessCondition(userId, projectTable.id),
        ),
      )
      .for("share");
    if (!field)
      throw new HTTPException(404, { message: "Custom field not found" });

    // Serialize even the first two edits, when there is no value row to lock.
    const { projectId } = field;
    const [task] = await tx
      .select({ id: taskTable.id })
      .from(taskTable)
      .where(and(eq(taskTable.id, taskId), eq(taskTable.projectId, projectId)))
      .for("no key update");
    if (!task)
      throw new HTTPException(404, { message: "Custom field not found" });

    const [current] = await tx
      .select()
      .from(customFieldValueTable)
      .where(
        and(
          eq(customFieldValueTable.taskId, taskId),
          eq(customFieldValueTable.fieldId, fieldId),
        ),
      );
    const { oldValue, newValue } = validateValueChange(
      field,
      current?.value ?? null,
      normalized,
    );
    const changed = oldValue !== newValue;
    if (current && !changed) return { result: current, projectId, changed };

    const [result] = await tx
      .insert(customFieldValueTable)
      .values({ taskId, fieldId, value: normalized })
      .onConflictDoUpdate({
        target: [customFieldValueTable.taskId, customFieldValueTable.fieldId],
        set: { value: sql`excluded.value` },
      })
      .returning();
    if (!result)
      throw new HTTPException(500, {
        message: "Failed to save custom field value",
      });
    if (changed) {
      await createActivities(
        [
          {
            taskId,
            type: "custom_field_changed",
            userId,
            content: null,
            eventData: {
              projectId,
              fieldId,
              fieldName: field.name,
              fieldType: field.type,
              oldValue,
              newValue,
            },
          },
        ],
        tx,
      );
    }
    return { result, projectId, changed };
  });

  if (changed)
    await publishEvent("task.custom_field_changed", {
      projectId,
      taskId,
      userId,
    });
  return result;
}

export default setCustomFieldValue;
