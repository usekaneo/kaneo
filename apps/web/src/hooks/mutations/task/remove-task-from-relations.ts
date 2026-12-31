import type { QueryClient } from "@tanstack/react-query";

type Relation = { sourceTaskId: string; targetTaskId: string };

// Cached relation lists are not refetched on mount, so drop deleted tasks here
// or a parent keeps showing a subtask that no longer exists.
export function removeTasksFromRelations(
  queryClient: QueryClient,
  deleted: ReadonlySet<string>,
) {
  queryClient.removeQueries({
    queryKey: ["task-relations"],
    predicate: ({ queryKey }) =>
      queryKey.length === 2 &&
      typeof queryKey[1] === "string" &&
      deleted.has(queryKey[1]),
  });

  queryClient.setQueriesData<Relation[]>(
    { queryKey: ["task-relations"] },
    (relations) =>
      relations?.filter(
        (relation) =>
          !deleted.has(relation.sourceTaskId) &&
          !deleted.has(relation.targetTaskId),
      ),
  );

  // Restart any relation fetch still in flight so it can't write the old list back.
  void queryClient.invalidateQueries({ queryKey: ["task-relations"] });
}
