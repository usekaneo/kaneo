import type { QueryClient } from "@tanstack/react-query";
import { invalidateMyWork } from "@/lib/invalidate-my-work";
import { invalidateTaskRelations } from "@/lib/invalidate-task-relations";

export function invalidateBulkTaskStatus(
  queryClient: QueryClient,
  taskIds: string[],
  projectId?: string,
) {
  const ids = new Set(taskIds);
  const selected = ({ queryKey: [, id] }: { queryKey: readonly unknown[] }) =>
    typeof id === "string" && ids.has(id);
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
  return queryClient.invalidateQueries({
    queryKey: projectId ? ["tasks", projectId] : ["tasks"],
  });
}
