import type { ProjectWithTasks } from "@/types/project";

export function removeTaskFromProject(
  project: ProjectWithTasks,
  taskIds: ReadonlySet<string>,
): ProjectWithTasks {
  return {
    ...project,
    columns: project.columns.map((column) => ({
      ...column,
      tasks: column.tasks.filter((task) => !taskIds.has(task.id)),
    })),
    plannedTasks: project.plannedTasks.filter((task) => !taskIds.has(task.id)),
    archivedTasks: project.archivedTasks.filter(
      (task) => !taskIds.has(task.id),
    ),
  };
}
