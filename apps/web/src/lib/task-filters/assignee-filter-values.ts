import { getTaskAssigneeIds } from "@/lib/task-assignees";
import { UNASSIGNED_ASSIGNEE_FILTER } from "./unassigned-assignee-filter";

/** The assignee filter options a task belongs to. */
export function assigneeFilterValues(
  task: Parameters<typeof getTaskAssigneeIds>[0],
): string[] {
  const ids = getTaskAssigneeIds(task);
  return ids.length > 0 ? ids : [UNASSIGNED_ASSIGNEE_FILTER];
}
