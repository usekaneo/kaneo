import { sql } from "drizzle-orm";
import { columnTable, taskTable } from "../database/schema";

// Completion belongs to the task's workflow, even when its parent is elsewhere.
export const taskIsCompleted = sql<boolean>`exists (
  select 1 from ${columnTable}
  where ${columnTable.projectId} = ${taskTable.projectId}
    and ${columnTable.slug} = ${taskTable.status}
    and ${columnTable.isFinal} = true
)`;

// Archived subtasks lose their column reference (`columnId` becomes null), so
// treat them as completed in subtask lists and progress counts without changing
// workflow/recurrence completion semantics.
export const subtaskIsCompleted = sql<boolean>`(
  ${taskTable.status} = 'archived'
  or ${taskIsCompleted}
)`;
