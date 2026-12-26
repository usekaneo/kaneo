import type { ProjectWithTasks } from "@/types/project";

export function projectProgress(project: ProjectWithTasks) {
  let totalTasks = 0;
  let completed = 0;
  for (const column of project.columns) {
    totalTasks += column.tasks.length;
    if (column.isFinal) completed += column.tasks.length;
  }
  return {
    totalTasks,
    completion: totalTasks ? Math.round((completed / totalTasks) * 100) : 0,
  };
}
