import { useMutation, useQueryClient } from "@tanstack/react-query";
import updateTaskDueDate from "@/fetchers/task/update-task-due-date";
import { markBoardCacheChanged } from "@/lib/board-cache-version";
import { updateBoardTaskCache } from "@/lib/update-board-task-cache";
import type Task from "@/types/task";
import { invalidateUpdatedTask } from "./invalidate-updated-task";

export function useUpdateTaskDueDate() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (task: Task) => updateTaskDueDate(task.id, task),
    onMutate: ({ projectId, id }) =>
      markBoardCacheChanged(queryClient, projectId, id),
    onSuccess: ({ dueDate, dueDateTimeZone }, { projectId, id }, version) => {
      invalidateUpdatedTask(queryClient, id, { dueDate });
      updateBoardTaskCache(
        queryClient,
        projectId,
        id,
        { dueDate, dueDateTimeZone: dueDateTimeZone ?? null },
        version,
      );
    },
  });
}
