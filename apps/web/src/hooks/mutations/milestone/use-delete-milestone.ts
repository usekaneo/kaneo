import { useMutation, useQueryClient } from "@tanstack/react-query";
import deleteMilestone from "@/fetchers/milestone/delete-milestone";
import { markBoardCacheChanged } from "@/lib/board-cache-version";

export function useDeleteMilestone() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (id: string) => deleteMilestone(id),
    onSuccess: async (milestone) => {
      // The milestone's tasks no longer belong to it.
      markBoardCacheChanged(queryClient, milestone.projectId);
      await Promise.all([
        queryClient.invalidateQueries({
          queryKey: ["milestones", milestone.projectId],
        }),
        queryClient.invalidateQueries({
          queryKey: ["tasks", milestone.projectId],
        }),
        queryClient.invalidateQueries({ queryKey: ["task"] }),
      ]);
    },
  });
}
