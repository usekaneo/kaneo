import type { ProjectWithTasks } from "@/types/project";
import type Task from "@/types/task";

export type AssignedTask = Task & {
  projectName: string;
  projectSlug: string;
  statusName: string;
  isFinal: boolean;
};

const PRIORITY_RANK: Record<string, number> = {
  urgent: 4,
  high: 3,
  medium: 2,
  low: 1,
};

// Every task with the project context the workspace pages show beside it.
export function indexTasks(projects: ProjectWithTasks[]) {
  return new Map(
    projects.flatMap((project) =>
      project.columns.flatMap((column) =>
        column.tasks.map((task): [string, AssignedTask] => [
          task.id,
          {
            ...task,
            projectName: project.name,
            projectSlug: project.slug,
            statusName: column.name,
            isFinal: column.isFinal,
          },
        ]),
      ),
    ),
  );
}

export function getAssignedTasks(
  tasks: ReadonlyMap<string, AssignedTask>,
  userId: string,
): AssignedTask[] {
  return [...tasks.values()]
    .filter((task) => task.userId === userId && !task.isFinal)
    .sort((left, right) => {
      const leftDue = left.dueDate ? new Date(left.dueDate).getTime() : null;
      const rightDue = right.dueDate ? new Date(right.dueDate).getTime() : null;
      if (leftDue !== rightDue) {
        if (leftDue === null) return 1;
        if (rightDue === null) return -1;
        return leftDue - rightDue;
      }
      return (
        (PRIORITY_RANK[right.priority ?? ""] ?? 0) -
        (PRIORITY_RANK[left.priority ?? ""] ?? 0)
      );
    });
}
