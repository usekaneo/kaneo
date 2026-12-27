import type { RealtimeEvent } from "./realtime-connection";

function changesOnlyTaskExtras(event: RealtimeEvent) {
  return (
    event.type === "COMMENT_UPDATED" ||
    event.type === "TASK_CUSTOM_FIELD_UPDATED"
  );
}

export function createBoardEventHandler(reload: () => void) {
  let timer: ReturnType<typeof setTimeout> | null = null;
  return (event: RealtimeEvent) => {
    // A comment or field change must not postpone a pending board update.
    if (changesOnlyTaskExtras(event)) return;
    if (timer !== null) clearTimeout(timer);
    timer = setTimeout(reload, 400);
  };
}

export function createTaskEventHandler(
  taskId: string,
  refetchDetail: () => Promise<unknown>,
  refetchExtras: () => Promise<unknown>,
) {
  return (event: RealtimeEvent) => {
    if (event.taskId && event.taskId !== taskId) return;
    if (!event.taskId || !changesOnlyTaskExtras(event)) void refetchDetail();
    void refetchExtras();
  };
}
