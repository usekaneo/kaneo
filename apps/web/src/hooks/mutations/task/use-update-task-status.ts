import { useMutation, useQueryClient } from "@tanstack/react-query";
import { syncWorkspaceBoardTask } from "@/lib/workspace-board/sync-workspace-board-task";
import { askToMoveSubtasks } from "@/components/task/subtask-move-dialog/ask-to-move-subtasks";
import bulkOperation from "@/fetchers/task/bulk-operation";
import updateTaskStatus from "@/fetchers/task/update-task-status";
import type Task from "@/types/task";
import { invalidateUpdatedTask } from "./invalidate-updated-task";

export function useUpdateTaskStatus() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (task: Task) => {
      // Boards already know which tasks have subtasks; other views ask the API.
      const subtasks =
        task.subtaskCounts?.total === 0
          ? []
          : await askToMoveSubtasks([task.id], task.status);
      if (subtasks.length)
        await bulkOperation({
          taskIds: [task.id],
          operation: "updateStatus",
          value: task.status,
          moveSubtasks: true,
        });
      else await updateTaskStatus(task.id, task);
      return subtasks;
    },
    onSuccess: (subtasks, variables) => {
      for (const { id, projectId } of subtasks) {
        invalidateUpdatedTask(queryClient, id);
        syncWorkspaceBoardTask(queryClient, { id, projectId });
      }
      invalidateUpdatedTask(queryClient, variables.id);
      syncWorkspaceBoardTask(queryClient, variables, variables);
      void queryClient.invalidateQueries({
        queryKey: ["tasks", variables.projectId],
      });
    },
  });
}
