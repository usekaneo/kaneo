import { useMutation, useQueryClient } from "@tanstack/react-query";
import createMilestone from "@/fetchers/milestone/create-milestone";
import type { MilestoneInput } from "@/types/milestone";

export function useCreateMilestone() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: ({
      projectId,
      data,
    }: {
      projectId: string;
      data: MilestoneInput & { title: string };
    }) => createMilestone(projectId, data),
    onSuccess: (milestone) =>
      queryClient.invalidateQueries({
        queryKey: ["milestones", milestone.projectId],
      }),
  });
}
