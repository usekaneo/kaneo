import { invalidateAfterFetch } from "@/lib/invalidate-after-fetch";
import type { QueryClient } from "@tanstack/react-query";
import { invalidateMyWork } from "@/lib/invalidate-my-work";
import { invalidateTaskRelations } from "@/lib/invalidate-task-relations";

type BoardScope = { projectId: string; workspaceId: string };

function invalidatePeerBoards(client: QueryClient, scope: BoardScope) {
  // A board can show a parent’s subtask counts without listing the child IDs.
  const peers = {
    queryKey: ["tasks"],
    predicate: ({ queryKey }: { queryKey: readonly unknown[] }) =>
      queryKey.length === 2 && queryKey[1] !== scope.projectId,
  };
  const inWorkspace = (data: unknown) =>
    (data as { workspaceId?: string } | undefined)?.workspaceId ===
    scope.workspaceId;

  // A first load can still be returning a pre-archive snapshot. Check its
  // workspace once known, without holding up the originating board.
  for (const board of client.getQueryCache().findAll({
    ...peers,
    fetchStatus: "fetching",
  })) {
    if (board.state.data !== undefined) continue;
    invalidateAfterFetch(client, board, "active", (result) =>
      inWorkspace(result.state.data),
    );
  }
  void client.invalidateQueries({
    queryKey: peers.queryKey,
    predicate: (query) =>
      peers.predicate(query) && inWorkspace(query.state.data),
  });
}

export function invalidateBulkTaskStatus(
  queryClient: QueryClient,
  taskIds: string[],
  scope?: BoardScope,
) {
  const ids = new Set(taskIds);
  const selected = ({ queryKey: [, id] }: { queryKey: readonly unknown[] }) =>
    typeof id === "string" && ids.has(id);
  for (const query of queryClient.getQueryCache().findAll({
    fetchStatus: "fetching",
    predicate: (query) =>
      query.state.data === undefined &&
      selected(query) &&
      (query.queryKey[0] === "task" || query.queryKey[0] === "activities"),
  })) {
    invalidateAfterFetch(
      queryClient,
      query,
      query.queryKey[0] === "task" ? "active" : "all",
    );
  }
  void queryClient.invalidateQueries({
    queryKey: ["task"],
    predicate: selected,
  });
  // Closed history panels and relation lists do not refetch on mount.
  void queryClient.invalidateQueries({
    queryKey: ["activities"],
    predicate: selected,
    refetchType: "all",
  });
  void invalidateTaskRelations(queryClient, ids);
  void queryClient.invalidateQueries({ queryKey: ["projects"] });
  void queryClient.invalidateQueries({ queryKey: ["notifications"] });
  invalidateMyWork(queryClient);
  if (scope) invalidatePeerBoards(queryClient, scope);
  return queryClient.invalidateQueries({
    queryKey: scope ? ["tasks", scope.projectId] : ["tasks"],
  });
}
