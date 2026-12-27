import type { QueryClient, QueryKey } from "@tanstack/react-query";

import type { RealtimeEvent } from "./realtime-connection";

function changesOnlyTaskExtras(event: RealtimeEvent) {
  return (
    event.type === "COMMENT_UPDATED" ||
    event.type === "TASK_CUSTOM_FIELD_UPDATED"
  );
}

export function refreshProjectQuery(client: QueryClient, queryKey: QueryKey) {
  const state = client.getQueryState(queryKey);
  const filters = { queryKey, exact: true };
  // Invalidation reuses a pending first read, which can predate the event.
  if (state?.fetchStatus === "fetching" && state.data === undefined)
    return client.resetQueries(filters);
  return client.invalidateQueries(filters);
}

export function createBoardEventHandler(reload: () => void) {
  let timer: ReturnType<typeof setTimeout> | null = null;
  return (event: RealtimeEvent, afterReconnect = false) => {
    // A pending reload already covers any changes missed during a disconnect.
    if (changesOnlyTaskExtras(event) && (!afterReconnect || timer !== null))
      return;
    if (timer !== null) clearTimeout(timer);
    timer = setTimeout(() => {
      timer = null;
      reload();
    }, 400);
  };
}

export function createTaskEventHandler(
  taskId: string,
  refetchDetail: () => Promise<unknown>,
  refetchExtras: () => Promise<unknown>,
) {
  return (event: RealtimeEvent, afterReconnect = false) => {
    if (!afterReconnect && event.taskId && event.taskId !== taskId) return;
    if (afterReconnect || !event.taskId || !changesOnlyTaskExtras(event))
      void refetchDetail();
    void refetchExtras();
  };
}
