import { sql } from "drizzle-orm";
import { columnTable, taskTable } from "../database/schema";

// Completion belongs to the task's workflow, even when its parent is elsewhere.
export const taskIsCompleted = sql<boolean>`exists (
  select 1 from ${columnTable}
  where ${columnTable.projectId} = ${taskTable.projectId}
    and ${columnTable.slug} = ${taskTable.status}
    and ${columnTable.isFinal} = true
)`;

// Match the archive trigger. A legacy task without a column ID is complete
// only if all matching columns agree, since slugs need not be unique.
export const subtaskIsCompleted = sql<boolean>`case
  when ${taskTable.status} = 'archived' then ${taskTable.completedBeforeArchive}
  else (
    select coalesce(bool_and(${columnTable.isFinal}), false) from ${columnTable}
    where ${columnTable.projectId} = ${taskTable.projectId}
      and ${columnTable.slug} = ${taskTable.status}
      and (${taskTable.columnId} is null or ${columnTable.id} = ${taskTable.columnId})
  )
end`;
