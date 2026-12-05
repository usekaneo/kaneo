import { useMutation, useQueryClient } from "@tanstack/react-query";
import updateMilestone from "@/fetchers/milestone/update-milestone";
import type { MilestoneInput } from "@/types/milestone";

export function useUpdateMilestone() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: ({ id, data }: { id: string; data: MilestoneInput }) =>
      updateMilestone(id, data),
    onSuccess: (milestone) =>
      queryClient.invalidateQueries({
        queryKey: ["milestones", milestone.projectId],
      }),
  });
}
