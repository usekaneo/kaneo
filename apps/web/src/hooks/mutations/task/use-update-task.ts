import type { TaskChanges } from "@kaneo/plugin-sdk/web";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { patchTask } from "@/fetchers/task/patch-task";
import { syncWorkspaceBoardTask } from "@/lib/workspace-board/sync-workspace-board-task";
import updateTask from "@/fetchers/task/update-task";
import type Task from "@/types/task";
import { invalidateUpdatedTask } from "./invalidate-updated-task";

export function useUpdateTask() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (input: Task | { taskId: string; changes: TaskChanges }) =>
      "changes" in input
        ? patchTask(input.taskId, input.changes)
        : updateTask(input.id, input),
    onSuccess: (task, input) => {
      invalidateUpdatedTask(
        queryClient,
        task.id,
        "changes" in input ? input.changes : undefined,
      );
      syncWorkspaceBoardTask(
        queryClient,
        task,
        "changes" in input ? undefined : input,
      );
      void queryClient.invalidateQueries({
        queryKey: ["tasks", task.projectId],
      });
    },
  });
}
