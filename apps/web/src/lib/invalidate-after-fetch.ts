import type { Query, QueryClient } from "@tanstack/react-query";

// TanStack Query reuses a first request when invalidated. It can also return
// links or a workspace that weren't visible when the mutation finished.
export function invalidateAfterFetch(
  client: QueryClient,
  query: Query,
  refetchType: "active" | "all",
  affected?: (result: Query) => boolean,
) {
  void query.promise?.then(
    () => {
      if (query.state.fetchStatus !== "idle" || (affected && !affected(query)))
        return;
      return client.invalidateQueries({
        queryKey: query.queryKey,
        exact: true,
        predicate: (current) => current === query,
        refetchType,
      });
    },
    () => undefined,
  );
}
