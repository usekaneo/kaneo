import {
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vite-plus/test";

import { createBoardEventHandlers } from "./project-events";
import {
  createRealtimeConnection,
  type RealtimeEvent,
  type RealtimeSocket,
  type ReconnectRefresh,
} from "./realtime-connection";

class FakeSocket implements RealtimeSocket {
  onopen: (() => void) | null = null;
  onmessage: ((message: { data: unknown }) => void) | null = null;
  onclose: (() => void) | null = null;
  onerror: (() => void) | null = null;
  sent: string[] = [];
  closed = false;
  send(data: string) {
    this.sent.push(data);
  }
  close() {
    this.closed = true;
  }
}

function setup(
  reconnect?: ReconnectRefresh,
  onEvent?: (event: RealtimeEvent) => void,
) {
  const sockets: FakeSocket[] = [];
  const events: unknown[] = [];
  const connection = createRealtimeConnection(
    () => {
      const socket = new FakeSocket();
      sockets.push(socket);
      return socket;
    },
    (event) => {
      events.push(event);
      onEvent?.(event);
    },
    reconnect,
  );
  return { sockets, events, connection };
}

function reconnectBoard() {
  const reload = vi.fn();
  const board = createBoardEventHandlers(reload);
  const { connection, sockets } = setup(board.reconnect, board.onEvent);
  connection.start();
  sockets[0].onopen?.();
  connection.stop();
  connection.start();
  sockets[1].onopen?.();
  return { connection, socket: sockets[1], reload };
}

beforeEach(() => {
  vi.useFakeTimers();
});
afterEach(() => {
  vi.useRealTimers();
});

describe("createRealtimeConnection", () => {
  it("passes on events and skips keepalive replies and non-JSON frames", () => {
    const { sockets, events, connection } = setup();
    connection.start();
    sockets[0].onmessage?.({ data: '{"type":"pong"}' });
    sockets[0].onmessage?.({ data: "hello" });
    sockets[0].onmessage?.({ data: '{"type":"task.updated","taskId":"t1"}' });
    expect(events).toEqual([{ type: "task.updated", taskId: "t1" }]);
  });

  it.each([
    { projectResync: "true" },
    { projectResync: 1 },
    { projectResync: {} },
    { projectResync: [true] },
    { payload: { projectResync: true } },
  ])("keeps a board refresh for malformed resync flags %j", (fields) => {
    const reload = vi.fn();
    const board = createBoardEventHandlers(reload);
    const { connection, sockets } = setup(board.reconnect, board.onEvent);
    connection.start();
    sockets[0].onopen?.();
    sockets[0].onmessage?.({
      data: JSON.stringify({ type: "COMMENT_UPDATED", taskId: "a", ...fields }),
    });
    vi.advanceTimersByTime(400);
    expect(reload).toHaveBeenCalledOnce();
    connection.stop();
  });

  it("does not start a keepalive when a stopped socket opens late", () => {
    const { sockets, connection } = setup();
    connection.start();
    const old = sockets[0];
    const oldOpen = old.onopen;
    connection.stop();
    connection.start();
    sockets[1].onopen?.();
    oldOpen?.();

    vi.advanceTimersByTime(30_000);
    expect(old.sent).toEqual([]);
    expect(sockets[1].sent).toEqual(['{"type":"ping"}']);
    connection.stop();
    expect(vi.getTimerCount()).toBe(0);
  });

  it("reconnects with backoff after the server closes the socket", () => {
    const { sockets, connection } = setup();
    connection.start();
    sockets[0].onclose?.();
    vi.advanceTimersByTime(1_999);
    expect(sockets).toHaveLength(1);
    vi.advanceTimersByTime(1);
    expect(sockets).toHaveLength(2);
  });

  it("catches up once on each quiet replacement, including a foreground restart", () => {
    const refresh = vi.fn();
    const { sockets, events, connection } = setup({ refresh });
    connection.start();
    sockets[0].onopen?.();
    vi.advanceTimersByTime(60_000);
    expect(refresh).not.toHaveBeenCalled();

    sockets[0].onclose?.();
    vi.advanceTimersByTime(2_000);
    sockets[1].onopen?.();
    sockets[1].onmessage?.({ data: '{"type":"pong"}' });
    sockets[1].onmessage?.({ data: '{"type":"PING"}' });
    vi.advanceTimersByTime(999);
    expect(refresh).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1);
    expect(refresh).toHaveBeenCalledOnce();
    sockets[1].onopen?.();
    vi.advanceTimersByTime(60_000);
    expect(refresh).toHaveBeenCalledOnce();
    expect(events).toEqual([]);

    connection.stop();
    connection.start();
    sockets[2].onopen?.();
    vi.advanceTimersByTime(1_000);
    expect(refresh).toHaveBeenCalledTimes(2);
    connection.stop();
    expect(vi.getTimerCount()).toBe(0);
  });

  it("includes an early hint in the refresh and delivers later events normally", () => {
    const refresh = vi.fn();
    const { sockets, events, connection } = setup({ refresh });
    connection.start();
    sockets[0].onopen?.();
    sockets[0].onclose?.();
    vi.advanceTimersByTime(2_000);
    sockets[1].onopen?.();
    vi.advanceTimersByTime(510);
    sockets[1].onmessage?.({ data: '{"type":"COMMENT_UPDATED"}' });
    expect(refresh).toHaveBeenCalledOnce();
    expect(events).toEqual([]);
    sockets[1].onmessage?.({ data: '{"type":"TASK_UPDATED"}' });
    vi.advanceTimersByTime(1_000);
    expect(events).toEqual([{ type: "TASK_UPDATED" }]);
    expect(refresh).toHaveBeenCalledOnce();
  });

  it("skips failed, short-lived, retired and stopped sockets", () => {
    const refresh = vi.fn();
    const { sockets, connection } = setup({ refresh });
    connection.start();
    sockets[0].onopen?.();
    sockets[0].onclose?.();
    vi.advanceTimersByTime(2_000);
    const lateOpen = sockets[1].onopen;
    sockets[1].onclose?.();
    vi.advanceTimersByTime(4_000);
    sockets[2].onopen?.();
    vi.advanceTimersByTime(100);
    sockets[2].onclose?.();
    vi.advanceTimersByTime(2_000);
    lateOpen?.();
    sockets[3].onopen?.();
    connection.stop();
    vi.advanceTimersByTime(60_000);
    expect(refresh).not.toHaveBeenCalled();
    expect(vi.getTimerCount()).toBe(0);
  });

  it("uses a board refresh already scheduled when the socket opens", () => {
    const reload = vi.fn();
    const board = createBoardEventHandlers(reload);
    const { sockets, connection } = setup(board.reconnect);
    connection.start();
    sockets[0].onopen?.();
    board.onEvent({ type: "TASK_UPDATED" });
    vi.advanceTimersByTime(180);
    connection.stop();
    connection.start();
    sockets[1].onopen?.();
    vi.advanceTimersByTime(219);
    expect(reload).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1);
    expect(reload).toHaveBeenCalledOnce();
    vi.advanceTimersByTime(1_000);
    expect(reload).toHaveBeenCalledOnce();
  });

  it.each([
    { delay: 30, statusChangeId: undefined },
    { delay: 510, statusChangeId: "change-1" },
  ])("coalesces board hints at $delay ms", ({ delay, statusChangeId }) => {
    const { socket, reload } = reconnectBoard();
    vi.advanceTimersByTime(delay);
    socket.onmessage?.({
      data: JSON.stringify({
        type: "TASK_UPDATED",
        taskId: "a",
        statusChangeId,
      }),
    });
    socket.onmessage?.({
      data: JSON.stringify({
        type: "TASK_RELATION_UPDATED",
        taskId: statusChangeId ? "a" : "",
        statusChangeId,
      }),
    });
    vi.advanceTimersByTime(399);
    socket.onmessage?.({ data: '{"type":"PROJECT_UPDATED"}' });
    expect(reload).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1);
    expect(reload).toHaveBeenCalledOnce();
    vi.advanceTimersByTime(1_000);
    expect(reload).toHaveBeenCalledOnce();

    socket.onmessage?.({ data: '{"type":"TASK_UPDATED"}' });
    vi.advanceTimersByTime(400);
    expect(reload).toHaveBeenCalledTimes(2);
  });

  it("keeps the quiet deadline when a late comment is the first hint", () => {
    const { socket, reload } = reconnectBoard();
    vi.advanceTimersByTime(890);
    socket.onmessage?.({ data: '{"type":"COMMENT_UPDATED","taskId":"b"}' });
    vi.advanceTimersByTime(109);
    expect(reload).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1);
    expect(reload).toHaveBeenCalledOnce();
    vi.advanceTimersByTime(400);
    expect(reload).toHaveBeenCalledOnce();
  });

  it("cancels both board deadlines when stopped during a burst", () => {
    const { connection, socket, reload } = reconnectBoard();
    socket.onmessage?.({ data: '{"type":"TASK_UPDATED"}' });
    connection.stop();
    vi.advanceTimersByTime(2_000);
    expect(reload).not.toHaveBeenCalled();
    expect(vi.getTimerCount()).toBe(0);
  });

  it("keeps every event for subscribers without a reconnect refresh", () => {
    const { sockets, events, connection } = setup();
    connection.start();
    sockets[0].onopen?.();
    connection.stop();
    connection.start();
    sockets[1].onopen?.();
    sockets[1].onmessage?.({ data: '{"type":"NOTIFICATION_CREATED"}' });
    vi.advanceTimersByTime(60_000);
    expect(events).toEqual([{ type: "NOTIFICATION_CREATED" }]);
  });

  it("ignores a late close from a stopped socket after restarting", () => {
    const { sockets, events, connection } = setup();
    connection.start();
    const old = sockets[0];
    const oldClose = old.onclose;
    const oldMessage = old.onmessage;
    connection.stop();
    expect(old.closed).toBe(true);

    connection.start();
    sockets[1].onopen?.();
    // The old socket's close event arrives after the new socket opened.
    oldClose?.();
    oldMessage?.({ data: '{"type":"task.updated"}' });
    vi.advanceTimersByTime(60_000);

    expect(sockets).toHaveLength(2);
    expect(events).toEqual([]);
    // The new socket's keepalive survives.
    expect(sockets[1].sent).toEqual(['{"type":"ping"}', '{"type":"ping"}']);
  });

  it("cancels a pending reconnect when stopped", () => {
    const { sockets, connection } = setup();
    connection.start();
    sockets[0].onclose?.();
    connection.stop();
    vi.advanceTimersByTime(60_000);
    expect(sockets).toHaveLength(1);
  });

  it("replaces a pending reconnect instead of adding a socket when started", () => {
    const { sockets, connection } = setup();
    connection.start();
    sockets[0].onclose?.();
    connection.start();
    vi.advanceTimersByTime(60_000);
    expect(sockets).toHaveLength(2);
  });
});
