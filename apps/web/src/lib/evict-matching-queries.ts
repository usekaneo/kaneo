import type { Query, QueryClient } from "@tanstack/react-query";

export function evictMatchingQueries(
  client: QueryClient,
  matches: (query: Query) => boolean,
) {
  // Check each response once, before cancellation can restore previous data.
  const affected = new Set(
    client.getQueryCache().findAll({ predicate: matches }),
  );
  if (!affected.size) return;
  const predicate = (query: Query) => affected.has(query);
  void client.cancelQueries({ predicate });
  // Removing an active query can strand a board opened during an access sync.
  client.removeQueries({ type: "inactive", predicate });
  void client.resetQueries({ type: "active", predicate });
}
