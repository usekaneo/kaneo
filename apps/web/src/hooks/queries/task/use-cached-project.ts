import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useParams } from "@tanstack/react-router";
import type { ProjectWithTasks } from "@/types/project";
import { useBoardProgress } from "./board-progress";
import { tasksQueryOptions } from "./tasks-query-options";

export function useCachedProject<T = ProjectWithTasks>(
  select?: (project: ProjectWithTasks) => T,
) {
  const { projectId = "" } = useParams({ strict: false });
  const queryClient = useQueryClient();
  const progress = useBoardProgress(projectId);
  return useQuery({
    ...tasksQueryOptions(queryClient, projectId),
    enabled: false,
    placeholderData: progress,
    select,
  }).data;
}
