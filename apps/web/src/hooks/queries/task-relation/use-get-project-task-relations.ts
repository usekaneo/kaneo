import { useQuery } from "@tanstack/react-query";
import getProjectTaskRelations from "@/fetchers/task-relation/get-project-task-relations";

function useGetProjectTaskRelations(projectId: string) {
  const { data, isPending, isPaused, isError, refetch } = useQuery({
    queryKey: ["task-relations", "project", projectId],
    queryFn: ({ signal }) => getProjectTaskRelations(projectId, signal),
    enabled: !!projectId,
    // The app disables refetchOnMount globally. Relations change while this
    // view is closed — a subtask added from a task detail panel, a cascade
    // from a delete — and an invalidation only marks an inactive query stale,
    // so without this the list would reopen on the edges it last saw.
    refetchOnMount: true,
  });

  // During a burst the first request can be cancelled before its replacement
  // starts. Keep the list and calendar waiting for their first set of edges.
  return {
    data,
    isLoading: !!projectId && isPending && !isPaused,
    isError,
    refetch,
  };
}

export default useGetProjectTaskRelations;
