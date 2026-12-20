import type { QueryClient } from "@tanstack/react-query";
import { invalidateAfterFetch } from "./invalidate-after-fetch";

export function invalidateProjectFieldValues(
  client: QueryClient,
  projectId: string,
) {
  for (const prefix of ["custom-field-values", "custom-field-filter-values"]) {
    const queryKey = [prefix, projectId];
    // Invalidation reuses a pending first load, which may predate the change.
    for (const query of client.getQueryCache().findAll({
      queryKey,
      exact: true,
      fetchStatus: "fetching",
    })) {
      if (query.state.data === undefined)
        invalidateAfterFetch(client, query, "active");
    }
    void client.invalidateQueries({ queryKey });
  }
}
