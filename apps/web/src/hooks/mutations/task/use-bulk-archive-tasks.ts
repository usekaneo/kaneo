import { useMutation, useQueryClient } from "@tanstack/react-query";
import bulkOperation from "@/fetchers/task/bulk-operation";
import { invalidateBulkTaskStatus } from "./invalidate-bulk-task-status";

export function useBulkArchiveTasks() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (taskIds: string[]) =>
      bulkOperation({ taskIds, operation: "updateStatus", value: "archived" }),
    onSuccess: (_, taskIds) => {
      invalidateBulkTaskStatus(queryClient, taskIds);
    },
  });
}
