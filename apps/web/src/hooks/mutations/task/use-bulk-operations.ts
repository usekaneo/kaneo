import { invalidateBulkTaskStatus } from "./invalidate-bulk-task-status";
import { useBulkArchiveTasks } from "./use-bulk-archive-tasks";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { invalidateTaskRelations } from "@/lib/invalidate-task-relations";
import { invalidateMyWork } from "@/lib/invalidate-my-work";
import { askToMoveSubtasks } from "@/components/task/subtask-move-dialog/ask-to-move-subtasks";
import bulkOperation, {
  type ExpectedColumn,
} from "@/fetchers/task/bulk-operation";
import deleteTask from "@/fetchers/task/delete-task";
import { BulkDeleteError } from "./bulk-delete-error";
import { reconcileDeletedTasks } from "./reconcile-deleted-tasks";
import { WORKSPACE_BOARD_KEY } from "@/lib/workspace-board/update-active-workspace-boards";

export function useBulkOperations() {
  const queryClientRef = useQueryClient();

  const invalidateCommon = () => {
    queryClientRef.invalidateQueries({ queryKey: ["tasks"] });
    queryClientRef.invalidateQueries({ queryKey: WORKSPACE_BOARD_KEY });
    queryClientRef.invalidateQueries({ queryKey: ["projects"] });
    invalidateMyWork(queryClientRef);
  };

  const invalidateLinkedTasks = (
    _result: unknown,
    { taskIds }: { taskIds: string[] },
  ) => {
    invalidateCommon();
    void invalidateTaskRelations(queryClientRef, new Set(taskIds));
  };

  const bulkDelete = useMutation({
    mutationFn: async (taskIds: string[]) => {
      const results = await Promise.allSettled(taskIds.map(deleteTask));
      const deleted = results.flatMap((item) =>
        item.status === "fulfilled" ? [item.value] : [],
      );
      const failure = results.find((item) => item.status === "rejected");
      if (failure) throw new BulkDeleteError(deleted, failure.reason);
      return deleted;
    },
    onSettled: (deleted, error) => {
      const completed =
        error instanceof BulkDeleteError ? error.deleted : deleted;
      if (completed) reconcileDeletedTasks(queryClientRef, completed);
    },
  });

  const bulkArchive = useBulkArchiveTasks();

  const bulkChangeStatus = useMutation({
    // Status changes must fail offline instead of running a stale confirmation when connectivity returns.
    networkMode: "always",
    mutationFn: async ({
      taskIds,
      status,
      expectedColumn,
    }: {
      taskIds: string[];
      status: string;
      expectedColumn?: ExpectedColumn;
    }) => {
      const subtasks = expectedColumn
        ? []
        : await askToMoveSubtasks(taskIds, status);
      const result = await bulkOperation({
        taskIds,
        operation: "updateStatus",
        value: status,
        ...(expectedColumn && { expectedColumn }),
        ...(subtasks.length > 0 && { moveSubtasks: true }),
      });
      return { ...result, subtasks };
    },
    onSuccess: ({ subtasks }, { taskIds, expectedColumn }) =>
      invalidateBulkTaskStatus(
        queryClientRef,
        [...taskIds, ...subtasks.map((subtask) => subtask.id)],
        expectedColumn,
      ),
  });

  // Adds one person to every task, or unassigns everyone without a user.
  const bulkAssign = useMutation({
    mutationFn: async ({
      taskIds,
      userId,
    }: {
      taskIds: string[];
      userId: string | null;
    }) => {
      await bulkOperation({
        taskIds,
        ...(userId
          ? { operation: "addAssignee", value: userId }
          : { operation: "updateAssignee", value: null }),
      });
    },
    onSuccess: invalidateLinkedTasks,
  });

  const bulkPriority = useMutation({
    mutationFn: async ({
      taskIds,
      priority,
    }: {
      taskIds: string[];
      priority: string;
    }) => {
      await bulkOperation({
        taskIds,
        operation: "updatePriority",
        value: priority,
      });
    },
    onSuccess: invalidateLinkedTasks,
  });

  const bulkAddLabel = useMutation({
    mutationFn: async ({
      taskIds,
      labelId,
    }: {
      taskIds: string[];
      labelId: string;
    }) => {
      await bulkOperation({
        taskIds,
        operation: "addLabel",
        value: labelId,
      });
    },
    onSuccess: () => {
      invalidateCommon();
      queryClientRef.invalidateQueries({ queryKey: ["labels"] });
    },
  });

  const bulkRemoveLabel = useMutation({
    mutationFn: ({
      taskIds,
      labelId,
    }: {
      taskIds: string[];
      labelId: string;
    }) => bulkOperation({ taskIds, operation: "removeLabel", value: labelId }),
    onSuccess: () => {
      invalidateCommon();
      queryClientRef.invalidateQueries({ queryKey: ["labels"] });
    },
  });

  const bulkDueDate = useMutation({
    mutationFn: async ({
      taskIds,
      dueDate,
    }: {
      taskIds: string[];
      dueDate: string | null;
    }) => {
      await bulkOperation({
        taskIds,
        operation: "updateDueDate",
        value: dueDate,
      });
    },
    onSuccess: invalidateCommon,
  });

  return {
    bulkDelete: bulkDelete.mutateAsync,
    isDeleting: bulkDelete.isPending,
    bulkArchive: bulkArchive.mutateAsync,
    bulkChangeStatus: bulkChangeStatus.mutateAsync,
    isChangingStatus: bulkChangeStatus.isPending,
    bulkAssign: bulkAssign.mutateAsync,
    bulkMoveToBacklog: (taskIds: string[]) =>
      bulkChangeStatus.mutateAsync({ taskIds, status: "planned" }),
    bulkMoveToBoard: bulkChangeStatus.mutateAsync,
    bulkPriority: bulkPriority.mutateAsync,
    bulkAddLabel: bulkAddLabel.mutateAsync,
    bulkRemoveLabel: bulkRemoveLabel.mutateAsync,
    bulkDueDate: bulkDueDate.mutateAsync,
  };
}
