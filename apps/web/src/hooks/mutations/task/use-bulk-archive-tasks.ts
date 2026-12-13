import { useMutation, useQueryClient } from "@tanstack/react-query";
import bulkOperation, {
  type ExpectedColumn,
} from "@/fetchers/task/bulk-operation";
import { invalidateBulkTaskStatus } from "./invalidate-bulk-task-status";

type ArchiveTasks = {
  expectedColumn: NonNullable<ExpectedColumn>;
  taskIds: string[];
};

export function useBulkArchiveTasks() {
  const queryClient = useQueryClient();
  return useMutation({
    networkMode: "always",
    mutationFn: async ({ taskIds, expectedColumn }: ArchiveTasks) => {
      // The server checks every selected row and the original column in one transaction.
      const result = await bulkOperation({
        taskIds,
        operation: "updateStatus",
        value: "archived",
        expectedColumn,
      });
      if (!result.success || result.updatedCount !== taskIds.length)
        throw new Error("Not all requested tasks were archived");
    },
    onSettled: (_result, _error, { expectedColumn, taskIds }) =>
      invalidateBulkTaskStatus(queryClient, taskIds, expectedColumn),
  });
}
