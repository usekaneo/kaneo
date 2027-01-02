import type { QueryClient, QueryFilters } from "@tanstack/react-query";
import {
  queryOfWorkspaceBoard,
  WORKSPACE_BOARD_KEY,
} from "./workspace-board/update-active-workspace-boards";

export function invalidateProjectArchive(
  client: QueryClient,
  workspaceId: string,
) {
  const affected: QueryFilters[] = [
    { queryKey: ["projects", workspaceId] },
    { queryKey: ["assigned-tasks", workspaceId] },
    { queryKey: ["workspace-activity", workspaceId] },
    {
      queryKey: WORKSPACE_BOARD_KEY,
      predicate: ({ queryKey }) =>
        queryKey[1] === workspaceId ||
        queryOfWorkspaceBoard(queryKey)?.scope === "all",
    },
  ];
  return Promise.all(
    affected.map((filter) => {
      // A first load started before the change would otherwise be reused.
      void client.cancelQueries({ ...filter, fetchStatus: "fetching" });
      return client.invalidateQueries(filter);
    }),
  );
}
