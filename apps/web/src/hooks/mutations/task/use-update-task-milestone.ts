import { useMutation, useQueryClient } from "@tanstack/react-query";
import updateTaskMilestone from "@/fetchers/task/update-task-milestone";
import {
  getBoardCacheVersion,
  markBoardCacheChanged,
} from "@/lib/board-cache-version";
import { updateBoardTaskCache } from "@/lib/update-board-task-cache";

type Variables = { id: string; projectId: string; milestoneId: string | null };

export function useUpdateTaskMilestone() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: ({ id, milestoneId }: Variables) =>
      updateTaskMilestone(id, milestoneId),
    onMutate: ({ id, projectId }: Variables) => {
      markBoardCacheChanged(queryClient, projectId, id);
      return { version: getBoardCacheVersion(queryClient, projectId, id) };
    },
    onSuccess: (updated, variables, context) => {
      queryClient.invalidateQueries({ queryKey: ["task", variables.id] });
      updateBoardTaskCache(
        queryClient,
        variables.projectId,
        variables.id,
        { milestoneId: updated.milestoneId ?? null },
        context?.version,
      );
    },
  });
}
