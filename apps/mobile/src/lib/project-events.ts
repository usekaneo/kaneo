import type { QueryClient, QueryKey } from "@tanstack/react-query";

import type { RealtimeEvent } from "./realtime-connection";

const BOARD_REFRESH_DELAY_MS = 400;

function canLimitRefreshToExtras(event: RealtimeEvent) {
  // Older servers can miss project events while the phone stays connected.
  return (
    event.projectResync === true &&
    (event.type === "COMMENT_UPDATED" ||
      event.type === "TASK_CUSTOM_FIELD_UPDATED")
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

export function createBoardEventHandlers(reload: () => void) {
  let timer: ReturnType<typeof setTimeout> | null = null;
  return {
    onEvent(event: RealtimeEvent) {
      if (canLimitRefreshToExtras(event)) return;
      if (timer !== null) clearTimeout(timer);
      timer = setTimeout(() => {
        timer = null;
        reload();
      }, BOARD_REFRESH_DELAY_MS);
    },
    // A scheduled reload will start after the socket opens and cover the gap.
    reconnect: {
      refresh: reload,
      isScheduled: () => timer !== null,
      hintDelayMs: BOARD_REFRESH_DELAY_MS,
    },
  };
}

export function createTaskEventHandlers(
  taskId: string,
  refetchDetail: () => Promise<unknown>,
  refetchExtras: () => Promise<unknown>,
) {
  const refresh = () => {
    void refetchDetail();
    void refetchExtras();
  };
  return {
    onEvent(event: RealtimeEvent) {
      if (event.taskId && event.taskId !== taskId) return;
      if (event.taskId && canLimitRefreshToExtras(event)) void refetchExtras();
      else refresh();
    },
    reconnect: { refresh },
  };
}
