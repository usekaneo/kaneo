import type Task from "@/types/task";
import type { TaskAssignee } from "@/types/task";

type AssignedTask = {
  assignees?: TaskAssignee[];
  userId?: string | null;
  assigneeName?: string | null;
  assigneeImage?: string | null;
};

/** Everyone assigned to a task, also when it only has the singular fields. */
export function getTaskAssignees(task: AssignedTask): TaskAssignee[] {
  if (task.assignees) return task.assignees;
  if (!task.userId) return [];
  return [
    {
      id: task.userId,
      name: task.assigneeName ?? "",
      image: task.assigneeImage ?? null,
    },
  ];
}

export function getTaskAssigneeIds(task: AssignedTask): string[] {
  return getTaskAssignees(task).map((assignee) => assignee.id);
}

/** The task fields for a list of assignees, including the singular ones. */
export function taskAssigneeFields(assignees: TaskAssignee[]) {
  const first = assignees[0];
  return {
    assignees,
    userId: first?.id ?? null,
    assigneeId: first?.id ?? null,
    assigneeName: first?.name ?? null,
    assigneeImage: first?.image ?? null,
  } satisfies Partial<Task>;
}
