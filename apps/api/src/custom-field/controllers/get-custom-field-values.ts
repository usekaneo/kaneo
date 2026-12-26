import { and, eq } from "drizzle-orm";
import db from "../../database";
import {
  customFieldDefinitionTable,
  customFieldValueTable,
  projectTable,
  taskTable,
} from "../../database/schema";
import { projectAccessCondition } from "../../project-access/project-access-condition";

async function getCustomFieldValues(
  scope: { taskId: string } | { projectId: string },
  workspaceId: string,
  viewerId: string,
) {
  return db
    .select({
      id: customFieldValueTable.id,
      taskId: customFieldValueTable.taskId,
      fieldId: customFieldValueTable.fieldId,
      value: customFieldValueTable.value,
      fieldName: customFieldDefinitionTable.name,
      fieldPosition: customFieldDefinitionTable.position,
      fieldType: customFieldDefinitionTable.type,
      fieldOptions: customFieldDefinitionTable.options,
    })
    .from(customFieldValueTable)
    .innerJoin(taskTable, eq(customFieldValueTable.taskId, taskTable.id))
    .innerJoin(projectTable, eq(taskTable.projectId, projectTable.id))
    .innerJoin(
      customFieldDefinitionTable,
      and(
        eq(customFieldValueTable.fieldId, customFieldDefinitionTable.id),
        eq(customFieldDefinitionTable.projectId, taskTable.projectId),
      ),
    )
    .where(
      and(
        "taskId" in scope
          ? eq(customFieldValueTable.taskId, scope.taskId)
          : eq(taskTable.projectId, scope.projectId),
        eq(projectTable.workspaceId, workspaceId),
        projectAccessCondition(viewerId, projectTable.id),
      ),
    );
}

export default getCustomFieldValues;
