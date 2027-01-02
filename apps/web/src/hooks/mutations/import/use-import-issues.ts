import { useMutation, useQueryClient } from "@tanstack/react-query";
import { invalidateMyWork } from "@/lib/invalidate-my-work";
import { WORKSPACE_BOARD_KEY } from "@/lib/workspace-board/update-active-workspace-boards";
import type { ImportIssuesTarget } from "@/types/import-issues-target";

export function useImportIssues<Result>(
  importIssues: (target: ImportIssuesTarget) => Promise<Result>,
  workspaceId: string | undefined,
) {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: importIssues,
    onSettled: async (_, _error, { projectId }) => {
      // Earlier pages can be committed even when a later request fails.
      invalidateMyWork(queryClient);
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["tasks", projectId] }),
        queryClient.invalidateQueries({ queryKey: WORKSPACE_BOARD_KEY }),
        queryClient.invalidateQueries({
          queryKey: workspaceId ? ["projects", workspaceId] : ["projects"],
          refetchType: "all",
        }),
        queryClient.invalidateQueries({
          queryKey: workspaceId ? ["labels", workspaceId] : ["labels"],
          refetchType: "all",
        }),
      ]);
    },
  });
}
