import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useParams } from "@tanstack/react-router";
import type { ProjectWithTasks } from "@/types/project";
import { tasksQueryOptions } from "./tasks-query-options";

export function useCachedProject<T = ProjectWithTasks>(
  select?: (project: ProjectWithTasks) => T,
) {
  const { projectId } = useParams({ strict: false });
  const queryClient = useQueryClient();
  return useQuery({
    ...tasksQueryOptions(queryClient, projectId ?? ""),
    enabled: false,
    select,
  }).data;
}
