import { hasProjectBoardTask } from "@/lib/board-task";
import { patchBoardTask } from "@/lib/patch-board-task";
import type { ProjectWithTasks } from "@/types/project";
import { taskAssigneeFields } from "@/lib/task-assignees";
import type Task from "@/types/task";
import type { TaskAssignee } from "@/types/task";

export function addCreatedTask(
  board: ProjectWithTasks | undefined,
  task: Partial<Task> &
    Pick<Task, "id" | "title" | "status" | "projectId" | "createdAt">,
  assignees: TaskAssignee[] = [],
) {
  if (!board || board.id !== task.projectId) return;
  // A refresh or a live update can arrive before the create response.
  if (hasProjectBoardTask(board, task.id)) return;

  const card: Task = {
    ...task,
    number: task.number ?? null,
    description: task.description ?? null,
    priority: task.priority ?? null,
    startDate: task.startDate ?? null,
    dueDate: task.dueDate ?? null,
    position: task.position ?? 0,
    ...taskAssigneeFields(task.assignees ?? assignees),
    labels: task.labels ?? [],
    externalLinks: task.externalLinks ?? [],
  };
  return patchBoardTask(board, task.id, card) ?? undefined;
}
