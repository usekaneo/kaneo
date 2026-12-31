import { sql } from "drizzle-orm";
import { activityTable, taskTable } from "../database/schema";

// The snapshot belongs to its original project, even if the field has
// been deleted or the task has moved since the edit.
export const customFieldActivityVisible = sql<boolean>`(
  ${activityTable.type} <> 'custom_field_changed'
  OR ${activityTable.eventData}->>'projectId' = ${taskTable.projectId}
)`;
