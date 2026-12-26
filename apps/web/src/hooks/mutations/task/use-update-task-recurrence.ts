import { useMutation, useQueryClient } from "@tanstack/react-query";
import updateTaskRecurrence from "@/fetchers/task/update-task-recurrence";
import {
  getBoardCacheVersion,
  markBoardCacheChanged,
} from "@/lib/board-cache-version";
import { updateBoardTaskCache } from "@/lib/update-board-task-cache";
import type Task from "@/types/task";
import type { TaskRecurrence } from "@/types/task/recurrence";

type Variables = { task: Task; recurrence: TaskRecurrence | null };

export function useUpdateTaskRecurrence() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: ({ task, recurrence }: Variables) =>
      updateTaskRecurrence(task.id, recurrence),
    // The picker edits the rule in place, so it shows each change right away.
    onMutate: async ({ task, recurrence }: Variables) => {
      const version = markBoardCacheChanged(
        queryClient,
        task.projectId,
        task.id,
      );
      const queryKey = ["task", task.id];
      await queryClient.cancelQueries({ queryKey });
      if (
        getBoardCacheVersion(queryClient, task.projectId, task.id) !== version
      )
        return { version };
      const previous = queryClient.getQueryData<Task>(queryKey)?.recurrence;
      const optimistic = queryClient.setQueryData<Task>(queryKey, (current) =>
        current ? { ...current, recurrence } : current,
      );
      return { previous, optimistic: optimistic?.recurrence, version };
    },
    onError: (_error, { task }, context) => {
      if (!context || !("optimistic" in context)) return;
      queryClient.setQueryData<Task>(["task", task.id], (current) =>
        current && current.recurrence === context.optimistic
          ? { ...current, recurrence: context.previous }
          : current,
      );
    },
    onSuccess: (updated, { task }, context) => {
      updateBoardTaskCache(
        queryClient,
        task.projectId,
        task.id,
        { recurrence: updated.recurrence ?? null },
        context?.version,
      );
    },
    onSettled: (_data, _error, { task }) => {
      queryClient.invalidateQueries({ queryKey: ["task", task.id] });
    },
  });
}
