import { useMutation, useQueryClient } from "@tanstack/react-query";
import updateTaskPriority from "@/fetchers/task/update-task-priority";
import { markBoardCacheChanged } from "@/lib/board-cache-version";
import { updateBoardTaskCache } from "@/lib/update-board-task-cache";
import type Task from "@/types/task";
import { invalidateUpdatedTask } from "./invalidate-updated-task";

export function useUpdateTaskPriority() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (task: Task) => updateTaskPriority(task.id, task),
    onMutate: ({ projectId, id }) =>
      markBoardCacheChanged(queryClient, projectId, id),
    onSuccess: (updated, { projectId, id }, version) => {
      const fields = { priority: updated.priority };
      invalidateUpdatedTask(queryClient, id);
      updateBoardTaskCache(queryClient, projectId, id, fields, version);
    },
  });
}
