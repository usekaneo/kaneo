import { useMutation, useQueryClient } from "@tanstack/react-query";
import deleteLabel from "@/fetchers/label/delete-label";
import { invalidateLabels } from "@/lib/invalidate-labels";
import { removeLabelFromTaskInTasksCache } from "./sync-task-labels-cache";

function useDeleteLabel() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: deleteLabel,
    onError: () => {
      // A preceding batch may have succeeded before the connection failed.
      invalidateLabels(queryClient);
      void queryClient.invalidateQueries({ queryKey: ["tasks"] });
    },
    onSuccess: (deletedLabel) => {
      queryClient.setQueryData(
        ["labels", deletedLabel.workspaceId],
        (existingLabels: Array<typeof deletedLabel> | undefined) =>
          existingLabels?.filter((label) => label.id !== deletedLabel.id),
      );

      if (deletedLabel.taskId) {
        queryClient.setQueryData(
          ["labels", deletedLabel.taskId],
          (existingLabels: Array<typeof deletedLabel> | undefined) =>
            existingLabels?.filter((label) => label.id !== deletedLabel.id) ??
            [],
        );

        removeLabelFromTaskInTasksCache(
          queryClient,
          deletedLabel.taskId,
          deletedLabel.id,
        );
        void queryClient.invalidateQueries({
          queryKey: ["labels", deletedLabel.workspaceId],
        });
        void queryClient.invalidateQueries({
          queryKey: ["labels", deletedLabel.taskId],
        });
      } else {
        invalidateLabels(queryClient);
        void queryClient.invalidateQueries({
          queryKey: ["tasks"],
        });
      }
    },
  });
}

export default useDeleteLabel;
