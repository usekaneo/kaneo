import { useMutation, useQueryClient } from "@tanstack/react-query";
import bulkOperation, {
  type ExpectedColumn,
} from "@/fetchers/task/bulk-operation";
import { invalidateBulkTaskStatus } from "./invalidate-bulk-task-status";

type ArchiveSelection =
  | string[]
  | { taskIds: string[]; expectedColumn: NonNullable<ExpectedColumn> };

export function useBulkArchiveTasks() {
  const queryClient = useQueryClient();
  return useMutation({
    networkMode: "always",
    mutationFn: async (selection: ArchiveSelection) => {
      const request = Array.isArray(selection)
        ? { taskIds: selection }
        : selection;
      const result = await bulkOperation({
        ...request,
        operation: "updateStatus",
        value: "archived",
      });
      if (!result.success || result.updatedCount !== request.taskIds.length)
        throw new Error("Not all requested tasks were archived");
      return result;
    },
    onSettled: (_result, _error, selection) =>
      Array.isArray(selection)
        ? invalidateBulkTaskStatus(queryClient, selection)
        : invalidateBulkTaskStatus(
            queryClient,
            selection.taskIds,
            selection.expectedColumn,
          ),
  });
}
