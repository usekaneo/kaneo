import type { QueryClient } from "@tanstack/react-query";
import type { ProjectWithTasks } from "@/types/project";

const MAX_SUGGESTIONS = 50;

/** Tasks from a board that is already loaded. Never starts a request. */
export function boardLinkSuggestions(
  queryClient: QueryClient,
  projectId: string,
  excludedIds: ReadonlySet<string>,
) {
  const board = queryClient.getQueryData<ProjectWithTasks>([
    "tasks",
    projectId,
  ]);
  return (board?.columns ?? [])
    .flatMap((column) => column.tasks)
    .filter((task) => !excludedIds.has(task.id))
    .slice(0, MAX_SUGGESTIONS)
    .map((task) => ({
      id: task.id,
      title: task.title,
      status: task.status,
      taskNumber: task.number,
      projectSlug: board?.slug,
      projectName: board?.name,
    }));
}
