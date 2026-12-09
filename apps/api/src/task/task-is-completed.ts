import { sql } from "drizzle-orm";
import { columnTable, taskTable } from "../database/schema";

// Completion belongs to the task's workflow, even when its parent is elsewhere.
export const taskIsCompleted = sql<boolean>`exists (
  select 1 from ${columnTable}
  where ${columnTable.projectId} = ${taskTable.projectId}
    and ${columnTable.slug} = ${taskTable.status}
    and ${columnTable.isFinal} = true
)`;

// Archived subtasks lose their column reference, so preserve completion only
// when the task was in a final column before it was archived.
export const subtaskIsCompleted = sql<boolean>`(
  ${taskIsCompleted}
  or (${taskTable.status} = 'archived' and ${taskTable.completedBeforeArchive} = true)
)`;
