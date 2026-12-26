import { invalidateAfterFetch } from "./invalidate-after-fetch";
import type { Query, QueryClient } from "@tanstack/react-query";
import { isPerTaskRelationQuery } from "./relation-query-keys";

type Relation = { sourceTaskId: string; targetTaskId: string };

export function invalidateTaskRelations(
  queryClient: QueryClient,
  taskIds: string | ReadonlySet<string>,
) {
  const ids = typeof taskIds === "string" ? new Set([taskIds]) : taskIds;
  const affected = (query: Query) => {
    if (!isPerTaskRelationQuery(query)) return false;
    const id = query.queryKey[1];
    if (typeof id === "string" && ids.has(id)) return true;
    const relations = query.state.data as Relation[] | undefined;
    return (
      relations?.some(
        (relation) =>
          ids.has(relation.sourceTaskId) || ids.has(relation.targetTaskId),
      ) ?? false
    );
  };

  // A pre-edit request can introduce a link missing from the cached list.
  // Initial loads also reuse their outstanding request when invalidated.
  for (const list of queryClient.getQueryCache().findAll({
    queryKey: ["task-relations"],
    fetchStatus: "fetching",
    predicate: isPerTaskRelationQuery,
  })) {
    invalidateAfterFetch(queryClient, list, "all", affected);
  }
  return queryClient.invalidateQueries({
    queryKey: ["task-relations"],
    predicate: affected,
    // Closed task details retain linked statuses and project IDs, and
    // refetchOnMount is disabled, so refresh inactive relation lists too.
    refetchType: "all",
  });
}
