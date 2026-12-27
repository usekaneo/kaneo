import type { Query, QueryClient } from "@tanstack/react-query";
import type Task from "@/types/task";
import { invalidateAfterFetch } from "./invalidate-after-fetch";
import { isPerTaskRelationQuery } from "./relation-query-keys";

// A missed status event also stales open task and linked-task views.
// Neither reads its status from the board or the project's edge list.
export function reconcileProjectTaskDetails(
  client: QueryClient,
  projectId: string,
) {
  const affected = (query: Query) => {
    const data = query.state.data;
    if (query.queryKey[0] === "task")
      return (data as Task | undefined)?.projectId === projectId;
    return (
      isPerTaskRelationQuery(query) &&
      Array.isArray(data) &&
      data.some(
        (link) =>
          link.sourceTask?.projectId === projectId ||
          link.targetTask?.projectId === projectId,
      )
    );
  };
  // A first load can still be in flight when the socket reconnects.
  for (const query of client.getQueryCache().findAll({
    type: "active",
    fetchStatus: "fetching",
    predicate: (query) =>
      query.queryKey[0] === "task" || isPerTaskRelationQuery(query),
  }))
    invalidateAfterFetch(client, query, "active", affected);
  void client.invalidateQueries({ type: "active", predicate: affected });
}
