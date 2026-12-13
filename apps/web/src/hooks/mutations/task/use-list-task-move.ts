import { useIsFetching, useQueryClient } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import type { moveBoardTask } from "@/components/kanban-board/move-task";
import { selectReorderBoard } from "@/components/kanban-board/select-reorder-board";
import { useBoardMoveQueue } from "@/components/kanban-board/use-board-move-queue";
import { markBoardCacheChanged } from "@/lib/board-cache-version";
import { toast } from "@/lib/toast";
import useProjectStore from "@/store/project";
import type { ProjectWithTasks } from "@/types/project";
import { useReorderTasks } from "./use-reorder-tasks";

export function useListTaskMove({
  projectId,
  disabled,
  completeProject,
  move,
}: {
  projectId: string;
  disabled: boolean;
  completeProject?: ProjectWithTasks;
  move: typeof moveBoardTask;
}) {
  const { t } = useTranslation();
  const queryClient = useQueryClient();
  const { mutate: reorder, isPending: isReordering } = useReorderTasks();
  const isFetching =
    useIsFetching({ queryKey: ["tasks", projectId], exact: true }) > 0;
  const { queueMove, pendingMoves } = useBoardMoveQueue({
    projectId,
    waiting: isReordering || isFetching,
    disabled,
    onMove: ({ activeId, overId }, onSettled) => {
      const queryKey = ["tasks", projectId];
      const previousBoard = selectReorderBoard(
        projectId,
        activeId,
        queryClient.getQueryData<ProjectWithTasks>(queryKey),
        completeProject,
      );
      const moved = previousBoard && move(previousBoard, activeId, overId);
      if (!previousBoard || !moved || !moved.tasks.length) {
        onSettled();
        return;
      }
      for (const task of moved.tasks)
        markBoardCacheChanged(queryClient, projectId, task.id);
      useProjectStore.getState().setProject(moved.project);
      queryClient.setQueryData(queryKey, moved.project);
      reorder(
        {
          projectId,
          tasks: moved.tasks,
          expectedTasks: moved.expectedTasks,
          previousBoard,
        },
        { onSettled: (_result, error) => onSettled(Boolean(error)) },
      );
    },
    onCancel: () => toast.error(t("tasks:board.reorderFailed")),
  });

  return {
    moveTask: (activeId: string, overId: string) =>
      queueMove({ activeId, overId }),
    // A second shortcut must target the next neighbour after the queued move.
    withPendingMoves: (project: ProjectWithTasks) =>
      pendingMoves.reduce(
        (board, { activeId, overId }) =>
          move(board, activeId, overId)?.project ?? board,
        project,
      ),
  };
}
