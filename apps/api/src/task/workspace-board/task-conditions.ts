import { and, inArray, notInArray, or, type SQL, sql } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import { labelTable, taskTable } from "../../database/schema";
import { assignedToAny, hasNoAssignee } from "../assignees/task-assignee-rows";
import { UNASSIGNED_FILTER } from "../schema";
import { dueDateConditions } from "../due-date-query";
import { taskInFinalColumn } from "../task-in-final-column";
import { VIRTUAL_STATUSES } from "../validate-task-fields";

export type WorkspaceBoardTaskFilters = {
  assigneeIds?: string[];
  status?: string[];
  priority?: string[];
  labelIds?: string[];
  dueBefore?: Date;
  dueAfter?: Date;
  dueDateFilterTimeZone?: string;
  includeCompleted?: boolean;
};

export function workspaceBoardTaskConditions(
  workspaceIds: readonly string[],
  projectIds: string[],
  filters: WorkspaceBoardTaskFilters,
) {
  const conditions: (SQL | undefined)[] = [
    inArray(taskTable.projectId, projectIds),
    notInArray(taskTable.status, [...VIRTUAL_STATUSES]),
  ];
  if (!filters.includeCompleted) {
    conditions.push(sql`not ${taskInFinalColumn}`);
  }
  if (filters.status?.length) {
    conditions.push(inArray(taskTable.status, filters.status));
  }
  if (filters.priority?.length) {
    conditions.push(inArray(taskTable.priority, filters.priority));
  }
  if (filters.assigneeIds?.length) {
    const userIds = filters.assigneeIds.filter(
      (id) => id !== UNASSIGNED_FILTER,
    );
    const includeUnassigned = filters.assigneeIds.includes(UNASSIGNED_FILTER);
    conditions.push(
      or(
        userIds.length ? assignedToAny(userIds) : undefined,
        includeUnassigned ? hasNoAssignee : undefined,
      ),
    );
  }
  if (filters.labelIds?.length) {
    // Every task carries its own copy of a label, so one id stands for every
    // label with the same name and color in the workspaces on the board. Color
    // case is ignored, like the label groups in the web filter menu.
    const selected = alias(labelTable, "selected_label");
    conditions.push(
      sql`exists (
        select 1 from ${labelTable}
        where ${labelTable.taskId} = ${taskTable.id}
          and exists (
            select 1 from ${labelTable} ${selected}
            where ${inArray(selected.id, filters.labelIds)}
              and ${inArray(selected.workspaceId, [...workspaceIds])}
              and ${selected.name} = ${labelTable.name}
              and lower(${selected.color}) = lower(${labelTable.color})
          )
      )`,
    );
  }
  conditions.push(
    ...dueDateConditions(
      filters.dueAfter,
      filters.dueBefore,
      filters.dueDateFilterTimeZone,
    ),
  );
  return and(...conditions);
}
