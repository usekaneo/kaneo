import { useMutation, useQueryClient } from "@tanstack/react-query";
import { deleteSavedView } from "@/fetchers/saved-view";
import { savedViewsQueryKey } from "@/hooks/queries/saved-view/use-saved-views";
import { toast } from "@/lib/toast";

export function useDeleteSavedView(projectId: string) {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (id: string) => deleteSavedView(projectId, id),
    // Also after a failure: another device may have deleted the view.
    onSettled: () =>
      queryClient.invalidateQueries({
        queryKey: savedViewsQueryKey(projectId),
        // The menu is closed while the confirmation dialog is open.
        refetchType: "all",
      }),
    onError: (error) => toast.error(error.message),
  });
}
