import { useMutation, useQueryClient } from "@tanstack/react-query";
import { type SavedViewConfig, updateSavedView } from "@/fetchers/saved-view";
import { savedViewsQueryKey } from "@/hooks/queries/saved-view/use-saved-views";
import { toast } from "@/lib/toast";

export function useUpdateSavedView(projectId: string) {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: ({
      id,
      ...changes
    }: {
      id: string;
      name?: string;
      config?: SavedViewConfig;
    }) => updateSavedView(projectId, id, changes),
    // Also after a failure: another device may have deleted the view.
    onSettled: () =>
      queryClient.invalidateQueries({
        queryKey: savedViewsQueryKey(projectId),
      }),
    onError: (error) => toast.error(error.message),
  });
}
