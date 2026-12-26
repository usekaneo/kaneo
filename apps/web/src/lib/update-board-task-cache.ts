import type { QueryClient } from "@tanstack/react-query";
import type { ProjectWithTasks } from "@/types/project";
import type Task from "@/types/task";
import {
  getBoardCacheVersion,
  markBoardCacheChanged,
} from "./board-cache-version";
import { whenQuerySettles } from "./when-query-settles";
import { patchBoardTask } from "./patch-board-task";
import { syncWorkspaceBoardTask } from "./workspace-board/sync-workspace-board-task";

export function updateBoardTaskCache(
  queryClient: QueryClient,
  projectId: string,
  taskId: string,
  fields: Partial<Task>,
  expectedVersion?: number,
) {
  const task = { id: taskId, projectId };
  const version =
    expectedVersion ?? markBoardCacheChanged(queryClient, projectId, taskId);
  const isCurrent = () =>
    getBoardCacheVersion(queryClient, projectId, taskId) === version;
  if (isCurrent()) {
    syncWorkspaceBoardTask(queryClient, task, fields, { refresh: false });
  } else {
    // A newer change may have edited a different field. Read just this task.
    syncWorkspaceBoardTask(queryClient, task);
  }

  const queryKey = ["tasks", projectId];
  const query = queryClient.getQueryCache().find({ queryKey, exact: true });
  whenQuerySettles(queryClient, query, () => {
    if (!isCurrent()) {
      void queryClient.invalidateQueries({ queryKey });
      return;
    }
    queryClient.setQueryData<ProjectWithTasks>(queryKey, (board) =>
      board
        ? (patchBoardTask(board, taskId, { ...fields, projectId }) ?? board)
        : board,
    );
  });
}
