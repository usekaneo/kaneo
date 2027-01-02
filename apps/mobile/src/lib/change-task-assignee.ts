import { api } from "./api/endpoints";
import type { Task, TaskAssignee } from "./api/types";

/**
 * Picking someone adds them, or removes them if they are already assigned.
 * `null` unassigns everyone. A server that keeps one assignee per task has no
 * list to add to, so there the pick replaces the assignee.
 */
export function changeTaskAssignee(
  task: { id: string; assignees?: TaskAssignee[] },
  userId: string | null,
): Promise<Task> {
  if (userId === null || !task.assignees)
    return api.updateAssignee(task.id, userId);
  return task.assignees.some((assignee) => assignee.id === userId)
    ? api.removeAssignee(task.id, userId)
    : api.addAssignee(task.id, userId);
}
