import { whenQuerySettles } from "../when-query-settles";
import type { QueryClient } from "@tanstack/react-query";
import type { WorkspaceBoardQuery } from "@/fetchers/task/get-workspace-board";
import type { ProjectWithTasks } from "@/types/project";

export const WORKSPACE_BOARD_KEY = ["workspace-board"] as const;

// See workspaceBoardQueryKey: the query is the third part of the key.
export function queryOfWorkspaceBoard(queryKey: readonly unknown[]) {
  const query = queryKey[2];
  return typeof query === "object" && query !== null
    ? (query as WorkspaceBoardQuery)
    : undefined;
}

// A board nobody is looking at reloads when it mounts again
// (refetchOnMount: "always"), so only boards on screen are kept current.
function activeBoards(queryClient: QueryClient) {
  return queryClient
    .getQueryCache()
    .findAll({ queryKey: WORKSPACE_BOARD_KEY })
    .filter((query) => query.getObserversCount() > 0);
}

/**
 * Apply a change to every workspace board on screen. `update` returns the new
 * board, or `null` when the change cannot be applied, which reloads that board.
 */
export function updateActiveWorkspaceBoards(
  queryClient: QueryClient,
  update: (
    board: ProjectWithTasks,
    queryKey: readonly unknown[],
  ) => ProjectWithTasks | null,
) {
  for (const query of activeBoards(queryClient)) {
    whenQuerySettles(queryClient, query, () => {
      const board = queryClient.getQueryData<ProjectWithTasks>(query.queryKey);
      if (!board) return;
      const next = update(board, query.queryKey);
      if (next === null) {
        void queryClient.invalidateQueries({ queryKey: query.queryKey });
        return;
      }
      if (next !== board) queryClient.setQueryData(query.queryKey, next);
    });
  }
}

export function hasActiveWorkspaceBoards(queryClient: QueryClient) {
  return activeBoards(queryClient).length > 0;
}
