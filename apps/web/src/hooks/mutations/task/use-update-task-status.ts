import { useMutation, useQueryClient } from "@tanstack/react-query";
import { syncWorkspaceBoardTask } from "@/lib/workspace-board/sync-workspace-board-task";
import updateTaskStatus from "@/fetchers/task/update-task-status";
import type Task from "@/types/task";
import { invalidateUpdatedTask } from "./invalidate-updated-task";

export function useUpdateTaskStatus() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (task: Task) => updateTaskStatus(task.id, task),
    onSuccess: (_, variables) => {
      invalidateUpdatedTask(queryClient, variables.id);
      syncWorkspaceBoardTask(queryClient, variables, variables);
      void queryClient.invalidateQueries({
        queryKey: ["tasks", variables.projectId],
      });
    },
  });
}
