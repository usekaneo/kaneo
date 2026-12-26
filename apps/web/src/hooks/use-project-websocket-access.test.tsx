import { windowId } from "@kaneo/libs";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, cleanup, renderHook } from "@testing-library/react";
import {
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vite-plus/test";
import { useProjectWebSocket } from "./use-project-websocket";

const board = ["tasks", "project-a"];
const other = ["tasks", "other"];
const client = new QueryClient({
  defaultOptions: { queries: { gcTime: Infinity, retry: false } },
});
const { auth, navigate } = vi.hoisted(() => ({
  navigate: vi.fn(),
  auth: {
    userId: "user-a" as string | null,
    sessionId: "session-a",
    getSession: vi.fn().mockResolvedValue({ data: null }),
  },
}));
vi.mock("@tanstack/react-router", () => ({ useNavigate: () => navigate }));
vi.mock("@/lib/auth-client", () => ({
  authClient: {
    getSession: auth.getSession,
    useSession: () => ({
      data: auth.userId
        ? { user: { id: auth.userId }, session: { id: auth.sessionId } }
        : null,
    }),
  },
}));

class TestSocket {
  static OPEN = 1;
  static instances: TestSocket[] = [];
  readyState = 0;
  onopen: (() => void) | null = null;
  onclose: ((event?: { code: number; reason?: string }) => void) | null = null;
  onmessage: ((event: { data: string }) => void) | null = null;
  send = vi.fn();
  // Deliberately delay close events to reproduce the project-switch race.
  close = vi.fn(() => {
    this.readyState = 3;
  });
  constructor(public url: string) {
    TestSocket.instances.push(this);
  }
  open() {
    this.readyState = 1;
    this.onopen?.();
  }
}

function connect() {
  return renderHook((id?: string) => useProjectWebSocket(id ?? "project-a"), {
    initialProps: "project-a",
    wrapper: ({ children }) => (
      <QueryClientProvider client={client}>{children}</QueryClientProvider>
    ),
  });
}

describe("project WebSocket access and lifecycle", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.stubGlobal("WebSocket", TestSocket);
    vi.stubEnv("VITE_API_URL", "http://localhost:1337");
    TestSocket.instances = [];
    auth.userId = "user-a";
    auth.sessionId = "session-a";
    client.setQueryData(board, { id: "project-a" });
    client.setQueryData(other, { id: "other" });
    vi.clearAllMocks();
  });
  afterEach(() => {
    cleanup();
    client.clear();
    vi.useRealTimers();
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
  });

  it("clears private data and stops reconnecting after access revocation", () => {
    connect();
    act(() => {
      TestSocket.instances[0].open();
      TestSocket.instances[0].onclose?.({
        code: 1008,
        reason: "Workspace access revoked",
      });
      vi.advanceTimersByTime(60_000);
    });
    expect(client.getQueryData(board)).toBeUndefined();
    expect(client.getQueryData(other)).toBeUndefined();
    expect(navigate).toHaveBeenCalledWith({ to: "/dashboard" });
    expect(TestSocket.instances).toHaveLength(1);
    expect(vi.getTimerCount()).toBe(0);
  });

  it("keeps the archived workspace route and refreshes its state without reconnecting", () => {
    const status = ["workspace-status", "workspace-a"];
    client.setQueryData(status, { archived: false });
    connect();
    act(() => {
      TestSocket.instances[0].open();
      TestSocket.instances[0].onclose?.({
        code: 1008,
        reason: "Workspace archived",
      });
      vi.advanceTimersByTime(60_000);
    });
    expect(client.getQueryData(board)).toBeUndefined();
    expect(client.getQueryState(status)?.isInvalidated).toBe(true);
    expect(navigate).not.toHaveBeenCalled();
    expect(client.getQueryData(other)).toEqual({ id: "other" });
    expect(TestSocket.instances).toHaveLength(1);
    expect(vi.getTimerCount()).toBe(0);
  });

  it("evicts only the revoked project and returns to its workspace dashboard", async () => {
    const projects = ["projects", "workspace-a"];
    client.setQueryData(projects, []);
    client.setQueryData([...projects, "project-a"], { id: "project-a" });
    connect();
    act(() => {
      TestSocket.instances[0].open();
      TestSocket.instances[0].onclose?.({
        code: 1008,
        reason: "Project access revoked",
      });
      vi.advanceTimersByTime(60_000);
    });
    expect(navigate).toHaveBeenCalledWith({
      to: "/dashboard/workspace/$workspaceId",
      params: { workspaceId: "workspace-a" },
    });
    await Promise.resolve();
    expect(client.getQueryData(board)).toBeUndefined();
    expect(client.getQueryData([...projects, "project-a"])).toBeUndefined();
    expect(client.getQueryState(projects)?.isInvalidated).toBe(true);
    expect(client.getQueryData(other)).toEqual({ id: "other" });
    expect(TestSocket.instances).toHaveLength(1);
    expect(vi.getTimerCount()).toBe(0);
  });

  it("falls back to the dashboard when the project's workspace is unknown", async () => {
    connect();
    act(() => {
      TestSocket.instances[0].onclose?.({
        code: 1008,
        reason: "Project access revoked",
      });
    });
    expect(navigate).toHaveBeenCalledWith({ to: "/dashboard" });
    await Promise.resolve();
    expect(client.getQueryData(board)).toBeUndefined();
    expect(client.getQueryData(other)).toEqual({ id: "other" });
  });

  it.each([
    ["no session", { data: null }],
    ["an expired session", { data: null, error: { status: 401 } }],
    [
      "another account's session",
      { data: { session: { id: "session-c" }, user: { id: "user-c" } } },
    ],
  ])(
    "stops reconnecting after the provider ends the session and the cookie holds %s",
    async (_, result) => {
      auth.getSession.mockResolvedValueOnce(result);
      connect();
      act(() => TestSocket.instances[0].open());
      await act(async () =>
        TestSocket.instances[0].onclose?.({
          code: 4001,
          reason: "Session ended",
        }),
      );
      act(() => vi.advanceTimersByTime(60_000));
      expect(TestSocket.instances).toHaveLength(1);
      expect(vi.getTimerCount()).toBe(0);
      expect(client.getQueryData(other)).toEqual({ id: "other" });
      expect(navigate).not.toHaveBeenCalled();
    },
  );

  it.each([
    [
      "fails",
      () => auth.getSession.mockRejectedValueOnce(new Error("offline")),
    ],
    [
      "reports a server error",
      () =>
        auth.getSession.mockResolvedValueOnce({
          data: null,
          error: { status: 503 },
        }),
    ],
  ])(
    "keeps reconnecting after the provider ends the session when the session check %s",
    async (_, failCheck) => {
      failCheck();
      connect();
      act(() => TestSocket.instances[0].open());
      await act(async () =>
        TestSocket.instances[0].onclose?.({
          code: 4001,
          reason: "Session ended",
        }),
      );
      act(() => vi.advanceTimersByTime(1000));
      expect(TestSocket.instances).toHaveLength(2);
      expect(client.getQueryData(other)).toEqual({ id: "other" });
      expect(navigate).not.toHaveBeenCalled();
    },
  );

  it("reconnects when the session changes but not on a plain rerender", () => {
    vi.stubEnv("VITE_API_URL", "https://example.com/api");
    const { rerender } = connect();
    expect(TestSocket.instances[0].url).toBe(
      `wss://example.com/api/ws/project-a?windowId=${windowId}`,
    );
    rerender();
    expect(TestSocket.instances).toHaveLength(1);
    auth.sessionId = "session-b";
    rerender();
    expect(TestSocket.instances).toHaveLength(2);
    expect(TestSocket.instances[0].close).toHaveBeenCalledOnce();
  });

  it("reconnects after the provider ends the session when another tab signed in again", async () => {
    auth.getSession.mockResolvedValueOnce({
      data: { session: { id: "session-b" }, user: { id: "user-a" } },
    });
    connect();
    act(() => TestSocket.instances[0].open());
    await act(async () =>
      TestSocket.instances[0].onclose?.({
        code: 4001,
        reason: "Session ended",
      }),
    );
    expect(TestSocket.instances).toHaveLength(2);
    expect(client.getQueryData(other)).toEqual({ id: "other" });
    expect(navigate).not.toHaveBeenCalled();
  });

  it("refreshes moved project data and reconnects without clearing access", () => {
    const affected = [
      ["projects", "workspace-a"],
      ["project", "project-a"],
      board,
      ["task", "task-a"],
      ["task-relations", "task-a"],
      ["external-links", "task-a"],
    ];
    for (const key of affected) client.setQueryData(key, {});
    connect();
    TestSocket.instances[0].onmessage?.({
      data: JSON.stringify({ type: "PROJECT_MOVED", projectId: "project-a" }),
    });
    for (const key of affected)
      expect(client.getQueryState(key)?.isInvalidated).toBe(true);
    expect(client.getQueryState(other)?.isInvalidated).toBe(false);
    act(() => {
      TestSocket.instances[0].onclose?.({
        code: 1008,
        reason: "Project workspace changed",
      });
      vi.advanceTimersByTime(1000);
    });
    expect(client.getQueryData(other)).toEqual({ id: "other" });
    expect(navigate).not.toHaveBeenCalled();
    expect(TestSocket.instances).toHaveLength(2);
  });

  it("ignores the old socket after switching projects and keeps pinging the new one", () => {
    const oldTask = ["task", "old-task"];
    client.setQueryData(oldTask, { projectId: "project-a" });
    vi.stubEnv("VITE_API_URL", "http://localhost:1337///");
    const { rerender, unmount } = connect();
    const old = TestSocket.instances[0];
    old.open();
    rerender("a b/c?d");
    const current = TestSocket.instances[1];
    expect(current.url).toBe(
      `ws://localhost:1337/api/ws/a%20b%2Fc%3Fd?windowId=${windowId}`,
    );
    current.open();
    old.onclose?.();
    old.onopen?.();
    old.onmessage?.({
      data: JSON.stringify({
        type: "COMMENT_UPDATED",
        projectId: "project-a",
        taskId: "old-task",
      }),
    });
    vi.advanceTimersByTime(30_000);
    expect(TestSocket.instances).toHaveLength(2);
    expect(old.close).toHaveBeenCalledOnce();
    expect(old.send).not.toHaveBeenCalled();
    expect(current.send).toHaveBeenCalledWith('{"type":"ping"}');
    expect(client.getQueryState(oldTask)?.isInvalidated).toBe(false);
    unmount();
    current.onclose?.();
    expect(current.close).toHaveBeenCalledOnce();
    expect(vi.getTimerCount()).toBe(0);
  });

  it("cancels a scheduled reconnect on logout and connects on login", () => {
    const { rerender, unmount } = connect();
    TestSocket.instances[0].onclose?.();
    expect(vi.getTimerCount()).toBe(1);
    auth.userId = null;
    rerender();
    vi.advanceTimersByTime(60_000);
    expect(TestSocket.instances).toHaveLength(1);
    auth.userId = "user-b";
    rerender();
    expect(TestSocket.instances).toHaveLength(2);
    unmount();
    expect(vi.getTimerCount()).toBe(0);
  });

  it("limits retries when each new connection drops before its first ping", () => {
    const { unmount } = connect();
    for (let retry = 0; retry < 5; retry++) {
      const current = TestSocket.instances.at(-1)!;
      current.open();
      current.onclose?.();
      vi.advanceTimersByTime(1000 * 2 ** retry - 1);
      expect(TestSocket.instances).toHaveLength(retry + 1);
      vi.advanceTimersByTime(1);
      expect(TestSocket.instances).toHaveLength(retry + 2);
    }
    TestSocket.instances.at(-1)?.onclose?.();
    vi.advanceTimersByTime(60_000);
    expect(TestSocket.instances).toHaveLength(6);
    expect(client.getQueryState(board)?.isInvalidated).toBe(true);
    unmount();
    expect(vi.getTimerCount()).toBe(0);
  });
});
