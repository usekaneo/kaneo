import { useMutation, useQueryClient } from "@tanstack/react-query";
import { askToMoveSubtasks } from "@/components/task/subtask-move-dialog/ask-to-move-subtasks";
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
      const subtasks = Array.isArray(selection)
        ? await askToMoveSubtasks(selection, "archived")
        : [];
      const result = await bulkOperation({
        ...request,
        ...(subtasks.length > 0 && { moveSubtasks: true }),
        operation: "updateStatus",
        value: "archived",
      });
      if (!result.success || result.updatedCount < request.taskIds.length)
        throw new Error("Not all requested tasks were archived");
      return subtasks;
    },
    onSettled: (subtasks, _error, selection) =>
      Array.isArray(selection)
        ? invalidateBulkTaskStatus(queryClient, [
            ...selection,
            ...(subtasks ?? []).map((subtask) => subtask.id),
          ])
        : invalidateBulkTaskStatus(
            queryClient,
            selection.taskIds,
            selection.expectedColumn,
          ),
  });
}
