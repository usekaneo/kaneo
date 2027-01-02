import { useMutation, useQueryClient } from "@tanstack/react-query";
import { createSavedView, type SavedViewConfig } from "@/fetchers/saved-view";
import { savedViewsQueryKey } from "@/hooks/queries/saved-view/use-saved-views";
import { toast } from "@/lib/toast";

export function useCreateSavedView(projectId: string) {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (view: { name: string; config: SavedViewConfig }) =>
      createSavedView(projectId, view),
    onSuccess: () =>
      queryClient.invalidateQueries({
        queryKey: savedViewsQueryKey(projectId),
      }),
    onError: (error) => toast.error(error.message),
  });
}
