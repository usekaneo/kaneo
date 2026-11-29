import { useCallback } from "react";
import { useCachedProject } from "@/hooks/queries/task/use-cached-project";
import type { ProjectWithTasks } from "@/types/project";

function selectTaskKeys(project: ProjectWithTasks) {
  const keys = new Map<string, string>();
  for (const task of [
    ...project.columns.flatMap((column) => column.tasks),
    ...project.plannedTasks,
    ...project.archivedTasks,
  ]) {
    if (task.number != null)
      keys.set(task.id, `${project.slug}-${task.number}`);
  }
  return keys;
}

// Resolve "SLUG-12" keys from the board data already in the query cache.
export function useBoardTaskKey() {
  const keys = useCachedProject(selectTaskKeys);
  return useCallback((taskId: string) => keys?.get(taskId), [keys]);
}
