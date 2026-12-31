import type { ProjectWithTasks } from "@/types/project";

export function getSelectedTasks(
  project: ProjectWithTasks | undefined,
  taskIds: { has: (id: string) => boolean },
) {
  if (!project) return [];
  return [
    ...project.columns.flatMap((column) => column.tasks),
    ...project.plannedTasks,
    ...project.archivedTasks,
  ].filter((task) => taskIds.has(task.id));
}
