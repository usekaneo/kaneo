import { useMutation, useQueryClient } from "@tanstack/react-query";
import updateTaskAssignee, {
  type TaskAssigneeChange,
} from "@/fetchers/task/update-task-assignee";
import { markBoardCacheChanged } from "@/lib/board-cache-version";
import { taskAssigneeFields } from "@/lib/task-assignees";
import { updateBoardTaskCache } from "@/lib/update-board-task-cache";
import { syncWorkspaceBoardTask } from "@/lib/workspace-board/sync-workspace-board-task";
import type Task from "@/types/task";
import { invalidateUpdatedTask } from "./invalidate-updated-task";

type UpdateTaskAssigneeInput = {
  task: Pick<Task, "id" | "projectId">;
  change: TaskAssigneeChange;
};

export function useUpdateTaskAssignee() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: ({ task, change }: UpdateTaskAssigneeInput) =>
      updateTaskAssignee(task.id, change),
    onMutate: ({ task }) =>
      markBoardCacheChanged(queryClient, task.projectId, task.id),
    onSuccess: (updated, { task }, version) => {
      const fields = taskAssigneeFields(updated.assignees ?? []);
      // The menu stays open, so its check marks must not wait for a refetch.
      queryClient.setQueryData<Task>(
        ["task", task.id],
        (current) => current && { ...current, ...fields },
      );
      invalidateUpdatedTask(queryClient, task.id);
      updateBoardTaskCache(
        queryClient,
        task.projectId,
        task.id,
        fields,
        version,
      );
      // A filtered board needs the whole task to show one that now matches.
      syncWorkspaceBoardTask(queryClient, task);
    },
  });
}
