import { useMutation, useQueryClient } from "@tanstack/react-query";
import updateTaskDescription from "@/fetchers/task/update-task-description";
import { markBoardCacheChanged } from "@/lib/board-cache-version";
import { updateBoardTaskCache } from "@/lib/update-board-task-cache";
import type Task from "@/types/task";
import { invalidateTaskActivity } from "./invalidate-updated-task";

export function useUpdateTaskDescription() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (task: Task) => updateTaskDescription(task.id, task),
    onMutate: ({ projectId, id }) =>
      markBoardCacheChanged(queryClient, projectId, id),
    onSuccess: (updated, { projectId, id }, version) => {
      const fields = { description: updated.description };
      invalidateTaskActivity(queryClient, id);
      updateBoardTaskCache(queryClient, projectId, id, fields, version);
    },
  });
}
