import type { Query, QueryClient } from "@tanstack/react-query";
import type Task from "@/types/task";
import { invalidateAfterFetch } from "./invalidate-after-fetch";
import { isPerTaskRelationQuery } from "./relation-query-keys";
import { whenQuerySettles } from "./when-query-settles";

// Task details and linked tasks store their own copies of status.
export function reconcileProjectTaskDetails(
  client: QueryClient,
  projectId: string,
  mode: "recovery" | "poll" = "recovery",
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
  // Closed relation lists do not refetch on mount. Drop just the affected
  // lists so reopening loads them without issuing requests on reconnect.
  client.removeQueries({
    queryKey: ["task-relations"],
    type: "inactive",
    predicate: affected,
  });

  // A slow read can span several polls. Only recovery needs to supersede
  // a request that may have started before a missed edit.
  if (mode === "poll") {
    void client.invalidateQueries({
      type: "active",
      fetchStatus: "idle",
      predicate: affected,
    });
    return;
  }

  const cache = client.getQueryCache();
  for (const query of cache.findAll({
    fetchStatus: "fetching",
    predicate: (query) =>
      (query.queryKey[0] === "task" && query.isActive()) ||
      isPerTaskRelationQuery(query),
  })) {
    // A pre-disconnect request can reveal its project after the list closes.
    if (isPerTaskRelationQuery(query) && !affected(query))
      whenQuerySettles(client, query, () => {
        if (!query.isActive() && affected(query)) cache.remove(query);
      });
    invalidateAfterFetch(client, query, "active", affected);
  }
  void client.invalidateQueries({ type: "active", predicate: affected });
}
