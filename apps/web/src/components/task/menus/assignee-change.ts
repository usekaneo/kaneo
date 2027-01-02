import type { TaskAssigneeChange } from "@/fetchers/task/update-task-assignee";

/** What picking an entry of the assignee menu does; "" is "Unassigned". */
export function assigneeChange(
  value: string,
  selectedIds: string[],
): TaskAssigneeChange {
  if (!value) return { clear: true };
  return selectedIds.includes(value) ? { remove: value } : { add: value };
}
