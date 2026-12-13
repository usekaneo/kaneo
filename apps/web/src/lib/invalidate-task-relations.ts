import type { QueryClient } from "@tanstack/react-query";
import { isPerTaskRelationQuery } from "./relation-query-keys";

type Relation = { sourceTaskId: string; targetTaskId: string };

export function invalidateTaskRelations(
  queryClient: QueryClient,
  taskIds: string | ReadonlySet<string>,
) {
  const ids = typeof taskIds === "string" ? new Set([taskIds]) : taskIds;
  return queryClient.invalidateQueries({
    queryKey: ["task-relations"],
    predicate: (query) => {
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
    },
    // Closed task details retain linked statuses and project IDs, and
    // refetchOnMount is disabled, so refresh inactive relation lists too.
    refetchType: "all",
  });
}
