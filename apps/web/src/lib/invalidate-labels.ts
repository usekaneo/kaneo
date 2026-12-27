import type { QueryClient } from "@tanstack/react-query";

export function invalidateLabels(client: QueryClient, workspaceId?: string) {
  const queryKey = workspaceId ? ["labels", workspaceId] : ["labels"];
  // Invalidation can reuse a first load or let an inactive request finish
  // with pre-edit data. Keep cached rows visible while active lists reload.
  void client.cancelQueries({ queryKey, fetchStatus: "fetching" });
  void client.invalidateQueries({ queryKey });
}
