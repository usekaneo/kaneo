import type { TaskAssignee } from "./api/types";

/** Everyone assigned, also from a server that only sends the singular fields. */
export function taskAssignees(task: {
  assignees?: TaskAssignee[];
  userId?: string | null;
  assigneeId?: string | null;
  assigneeName?: string | null;
  assigneeImage?: string | null;
}): TaskAssignee[] {
  if (task.assignees) return task.assignees;
  const id = task.assigneeId ?? task.userId;
  if (!id && !task.assigneeName) return [];
  return [
    {
      id: id ?? "",
      name: task.assigneeName ?? "",
      image: task.assigneeImage,
    },
  ];
}
