import { useMutation, useQueryClient } from "@tanstack/react-query";
import updateTaskTitle from "@/fetchers/task/update-task-title";
import { markBoardCacheChanged } from "@/lib/board-cache-version";
import { updateBoardTaskCache } from "@/lib/update-board-task-cache";
import type Task from "@/types/task";
import { invalidateUpdatedTask } from "./invalidate-updated-task";

export function useUpdateTaskTitle() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (task: Task) => updateTaskTitle(task.id, task),
    onMutate: ({ projectId, id }) =>
      markBoardCacheChanged(queryClient, projectId, id),
    onSuccess: (updated, { projectId, id }, version) => {
      const fields = { title: updated.title };
      invalidateUpdatedTask(queryClient, id);
      updateBoardTaskCache(queryClient, projectId, id, fields, version);
    },
  });
}
