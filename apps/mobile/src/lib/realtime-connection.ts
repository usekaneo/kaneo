export type RealtimeEvent = {
  type: string;
  workspaceId?: string;
  projectId?: string;
  projectResync?: boolean;
  taskId?: string;
};

export type ReconnectRefresh = {
  refresh: () => void;
  isScheduled?: () => boolean;
  hintDelayMs?: number;
};

/** The part of WebSocket the connection uses, so tests can pass a fake. */
export type RealtimeSocket = {
  onopen: (() => void) | null;
  onmessage: ((message: { data: unknown }) => void) | null;
  onclose: (() => void) | null;
  onerror: (() => void) | null;
  send(data: string): void;
  close(): void;
};

function parseEvent(data: unknown): RealtimeEvent | null {
  try {
    const event = JSON.parse(String(data)) as RealtimeEvent;
    return event?.type && event.type !== "PING" && event.type !== "pong"
      ? event
      : null;
  } catch {
    // Ignore non-JSON frames.
    return null;
  }
}

/**
 * Keeps one socket open between `start()` and `stop()`, reconnecting with backoff. Each socket
 * owns its keepalive, and `stop()` detaches its handlers, so a close event that arrives late
 * (common on iOS after a quick app switch) cannot touch the next socket or open a second one.
 * Opt into a reconnect refresh only for hints where it covers any early event.
 */
export function createRealtimeConnection(
  openSocket: () => RealtimeSocket,
  onEvent: (event: RealtimeEvent) => void,
  reconnect?: ReconnectRefresh,
) {
  let current: { socket: RealtimeSocket; dispose: () => void } | null = null;
  let retry: ReturnType<typeof setTimeout> | null = null;
  let attempt = 0;
  let firstSocket = true;

  const connect = () => {
    const socket = openSocket();
    const replacement = !firstSocket;
    firstSocket = false;
    let keepAlive: ReturnType<typeof setInterval> | null = null;
    let quietTimer: ReturnType<typeof setTimeout> | null = null;
    let hintTimer: ReturnType<typeof setTimeout> | null = null;
    const cancelCatchUp = () => {
      if (quietTimer !== null) clearTimeout(quietTimer);
      if (hintTimer !== null) clearTimeout(hintTimer);
      quietTimer = hintTimer = null;
    };
    const catchUp = () => {
      if (quietTimer === null) return;
      cancelCatchUp();
      reconnect?.refresh();
    };
    const dispose = () => {
      cancelCatchUp();
      if (keepAlive !== null) clearInterval(keepAlive);
      keepAlive = null;
      socket.onopen = socket.onmessage = socket.onclose = socket.onerror = null;
    };
    current = { socket, dispose };
    socket.onopen = () => {
      if (current?.socket !== socket || keepAlive !== null) return;
      attempt = 0;
      // The server only accepts this exact text keepalive.
      keepAlive = setInterval(() => socket.send('{"type":"ping"}'), 30_000);
      // The server doesn't replay missed edits. Give rapid app switches and
      // incoming changes a second to settle before refreshing a quiet project.
      if (replacement && reconnect && !reconnect.isScheduled?.())
        quietTimer = setTimeout(catchUp, 1_000);
    };
    socket.onmessage = (message) => {
      if (current?.socket !== socket) return;
      const event = parseEvent(message.data);
      if (!event) return;
      if (quietTimer === null) onEvent(event);
      else if (reconnect?.hintDelayMs) {
        // A single status edit sends both task and relation hints. The first
        // hint sets a deadline, and neither timer moves with later hints.
        hintTimer ??= setTimeout(catchUp, reconnect.hintDelayMs);
      } else catchUp();
    };
    socket.onclose = () => {
      dispose();
      if (current?.socket !== socket) return;
      current = null;
      attempt += 1;
      retry = setTimeout(
        () => {
          retry = null;
          connect();
        },
        Math.min(30_000, 2_000 * attempt),
      );
    };
    socket.onerror = () => socket.close();
  };

  const stop = () => {
    if (retry) clearTimeout(retry);
    retry = null;
    const last = current;
    current = null;
    last?.dispose();
    last?.socket.close();
  };

  return {
    start() {
      stop();
      attempt = 0;
      connect();
    },
    stop,
  };
}
