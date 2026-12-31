import type { Query, QueryClient, QueryKey } from "@tanstack/react-query";

const QUIET_MS = 100;
const MAX_WAIT_MS = 500;

export function createProjectReads(client: QueryClient, projectId: string) {
  const cache = client.getQueryCache();
  // Track only this socket's requests without retaining settled responses.
  const requests = new WeakSet<Promise<unknown>>();

  function createRefresh(queryKey: QueryKey) {
    const { queryHash } = client.defaultQueryOptions({ queryKey });
    let timer: ReturnType<typeof setTimeout> | undefined;
    let stopWaiting: (() => void) | undefined;
    let lastChange = -Infinity;
    let lastRead = -Infinity;

    function clearPending() {
      clearTimeout(timer);
      stopWaiting?.();
      stopWaiting = undefined;
    }

    function refetch(query: Query) {
      // A remount, a local edit, or a cache eviction can supersede the timer.
      if (
        cache.get(queryHash) !== query ||
        !query.state.isInvalidated ||
        !query.isActive()
      )
        return;
      if (query.state.fetchStatus !== "idle") {
        // A local refresh can satisfy the queued read. Wait for its result
        // and unsubscribe before starting our own, even if that one fails.
        if (query.promise && requests.has(query.promise)) return;
        stopWaiting = cache.subscribe((event) => {
          if (event.query !== query) return;
          if (event.type === "removed" || !query.isActive())
            return clearPending();
          if (event.type !== "updated" || query.state.fetchStatus !== "idle")
            return;
          clearPending();
          if (event.action.type !== "error") return;
          const status = event.action.error?.status;
          if (status !== 401 && status !== 403 && status !== 404)
            refetch(query);
        });
        return;
      }
      lastRead = performance.now();
      void client.refetchQueries({ queryKey, type: "active", exact: true });
      if (query.promise) requests.add(query.promise);
    }

    function invalidate(reason: "event" | "reconcile" = "event") {
      clearPending();
      const query = cache.get(queryHash);
      if (!query) return;

      // Even a pending first load can contain pre-change data. Reject it now,
      // and leave closed views invalidated so they refetch on mount.
      if (query.state.fetchStatus !== "idle")
        void query.cancel({ revert: true });
      query.invalidate();
      if (!query.isActive()) return;

      // Start isolated edits immediately. During continuous traffic, start
      // another read at least every MAX_WAIT_MS, then one after quiet.
      const now = performance.now();
      const remaining = MAX_WAIT_MS - (now - lastRead);
      if (
        reason === "reconcile" ||
        now - lastChange >= QUIET_MS ||
        remaining <= 0
      )
        refetch(query);
      else
        timer = setTimeout(() => refetch(query), Math.min(QUIET_MS, remaining));
      lastChange = reason === "reconcile" ? -Infinity : now;
    }

    function cancel() {
      clearPending();
      lastChange = -Infinity;
      const query = cache.get(queryHash);
      // Do not cancel a newer request started by a different view or mutation.
      if (query?.promise && requests.has(query.promise))
        void query.cancel({ revert: true });
    }

    return { invalidate, cancel };
  }

  const values = createRefresh(["custom-field-values", projectId]);
  const filters = createRefresh(["custom-field-filter-values", projectId]);
  const hierarchy = createRefresh(["task-relations", "project", projectId]);
  return {
    fields(reason: "event" | "reconcile" = "event") {
      values.invalidate(reason);
      filters.invalidate(reason);
    },
    hierarchy: hierarchy.invalidate,
    cancel() {
      values.cancel();
      filters.cancel();
      hierarchy.cancel();
    },
  };
}
