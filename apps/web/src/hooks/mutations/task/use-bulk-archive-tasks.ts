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
      if (
        !Array.isArray(selection) &&
        (!result.success || result.updatedCount !== selection.taskIds.length)
      )
        throw new Error("Not all requested tasks were archived");
      return result;
    },
    onSettled: (_result, _error, selection) => {
      invalidateBulkTaskStatus(
        queryClient,
        Array.isArray(selection) ? selection : selection.taskIds,
      );
    },
  });
}
