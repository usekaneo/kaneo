import type { Query, QueryClient } from "@tanstack/react-query";

// Let an in-flight load finish, then apply edits to that same cache entry.
// Never replay edits onto a replacement query after a scope change.
export function whenQuerySettles(
  queryClient: QueryClient,
  query: Query | undefined,
  apply: () => void,
) {
  if (query?.state.fetchStatus !== "fetching") {
    apply();
    return;
  }
  const unsubscribe = queryClient
    .getQueryCache()
    .subscribe(({ query: changed, type }) => {
      if (changed !== query) return;
      if (type === "removed" || changed.state.fetchStatus === "idle") {
        unsubscribe();
        if (type !== "removed") apply();
      }
    });
}
