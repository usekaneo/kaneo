import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import reorderTasks, { type TaskReorder } from "@/fetchers/task/reorder-tasks";
import { rollbackBoardReorder } from "@/components/kanban-board/apply-reorder";
import { askToMoveSubtasks } from "@/components/task/subtask-move-dialog/ask-to-move-subtasks";
import { HttpError } from "@/lib/http-error";
import { invalidateMyWork } from "@/lib/invalidate-my-work";
import { toast } from "@/lib/toast";
import { WORKSPACE_BOARD_KEY } from "@/lib/workspace-board/update-active-workspace-boards";
import type { ProjectWithTasks } from "@/types/project";
import { invalidateTaskActivity } from "./invalidate-updated-task";

function hasSubtasks(board: ProjectWithTasks, taskId: string) {
  const task = [
    ...(board.columns ?? []).map((column) => column.tasks),
    board.plannedTasks ?? [],
    board.archivedTasks ?? [],
  ]
    .flat()
    .find(({ id }) => id === taskId);
  return Boolean(task?.subtaskCounts?.total);
}

export function useReorderTasks() {
  const queryClient = useQueryClient();
  const { t } = useTranslation();
  return useMutation({
    mutationFn: async ({
      previousBoard,
      ...request
    }: TaskReorder & { previousBoard: ProjectWithTasks }) => {
      const [moved] = request.tasks.filter((task) => task.status !== undefined);
      const subtasks =
        moved?.status && hasSubtasks(previousBoard, moved.id)
          ? await askToMoveSubtasks([moved.id], moved.status)
          : [];
      await reorderTasks(
        subtasks.length ? { ...request, moveSubtasks: true } : request,
      );
      return subtasks;
    },
    onSuccess: async (subtasks, variables) => {
      if (variables.tasks.some((task) => task.status !== undefined)) {
        invalidateMyWork(queryClient);
        void queryClient.invalidateQueries({ queryKey: ["projects"] });
        void queryClient.invalidateQueries({ queryKey: WORKSPACE_BOARD_KEY });
      }
      for (const { id } of subtasks) invalidateTaskActivity(queryClient, id);
      for (const task of variables.tasks) {
        void queryClient.invalidateQueries({ queryKey: ["task", task.id] });
        // The history panel does not refetch on mount. Refresh cached limits too.
        if (task.status !== undefined)
          void queryClient.invalidateQueries({
            queryKey: ["activities", task.id],
            refetchType: "all",
          });
      }
      // Keep move queues pending until the replacement board is available.
      await queryClient.invalidateQueries({
        queryKey: ["tasks", variables.projectId],
      });
    },
    onError: (error, { projectId, previousBoard, tasks }) => {
      const queryKey = ["tasks", projectId];
      const current = queryClient.getQueryData<ProjectWithTasks>(queryKey);
      const restored = current
        ? rollbackBoardReorder(current, previousBoard, tasks)
        : null;
      if (restored) queryClient.setQueryData(queryKey, restored);
      const detail =
        error instanceof HttpError && [400, 413].includes(error.status)
          ? (error.issues?.[0]?.message ?? error.message)
          : undefined;
      toast.error(t("tasks:board.reorderFailed"), { description: detail });
      void queryClient.invalidateQueries({ queryKey });
    },
  });
}
