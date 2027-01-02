import {
  QueryClient,
  QueryClientProvider,
  QueryObserver,
} from "@tanstack/react-query";
import { act, cleanup, renderHook } from "@testing-library/react";
import {
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vite-plus/test";
import { useUserWebSocket } from "./use-user-websocket";

const cache = new QueryClient({
  defaultOptions: { queries: { gcTime: Infinity, retry: false } },
});
const notifications = ["notifications", "user-a"];
const { auth, navigate, getProjects } = vi.hoisted(() => ({
  navigate: vi.fn(),
  getProjects: vi.fn(),
  auth: {
    userId: "user-a" as string | null,
    sessionId: "session-a",
    workspaceId: "workspace",
    pathname: "",
    notify: vi.fn(),
    signOut: vi.fn().mockResolvedValue(undefined),
    getSession: vi.fn().mockResolvedValue({ data: null }),
  },
}));
vi.mock("@tanstack/react-router", () => ({
  useNavigate: () => navigate,
  useLocation: () =>
    auth.pathname || `/dashboard/workspace/${auth.workspaceId}`,
}));
vi.mock("@/lib/auth-client", () => ({
  authClient: {
    $store: { notify: auth.notify },
    signOut: auth.signOut,
    getSession: auth.getSession,
    useSession: () => ({
      data: auth.userId
        ? {
            user: { id: auth.userId },
            session: {
              id: auth.sessionId,
              activeOrganizationId: auth.workspaceId,
            },
          }
        : null,
    }),
  },
}));
vi.mock("@/fetchers/project/get-projects", () => ({ default: getProjects }));

function connect() {
  return renderHook(useUserWebSocket, {
    wrapper: ({ children }) => (
      <QueryClientProvider client={cache}>{children}</QueryClientProvider>
    ),
  });
}

class TestSocket {
  static OPEN = 1;
  static instances: TestSocket[] = [];
  readyState = 0;
  onopen: (() => void) | null = null;
  onclose: ((event?: { code: number }) => void) | null = null;
  onmessage: ((event: { data: string }) => void) | null = null;
  send = vi.fn();
  close = vi.fn(() => {
    this.readyState = 3;
  });
  constructor() {
    TestSocket.instances.push(this);
  }
  message(type: string, rest: Record<string, unknown> = {}) {
    this.onmessage?.({ data: JSON.stringify({ type, ...rest }) });
  }
  open() {
    this.readyState = 1;
    this.onopen?.();
  }
}

describe("user WebSocket lifecycle", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.stubGlobal("WebSocket", TestSocket);
    vi.stubEnv("VITE_API_URL", "http://localhost:1337");
    TestSocket.instances = [];
    auth.userId = "user-a";
    auth.sessionId = "session-a";
    auth.workspaceId = "workspace";
    auth.pathname = "";
    cache.setQueryData(notifications, ["private"]);
    getProjects.mockReset();
    vi.clearAllMocks();
  });
  afterEach(() => {
    cleanup();
    cache.clear();
    vi.useRealTimers();
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
  });

  it("restarts a pending calendar label request and keeps the cached catalog visible", async () => {
    const untouched = ["labels", "other", "calendar", "project"];
    const catalog = ["labels", "workspace"];
    const definitions = [...catalog, "definitions"];
    cache.setQueryData(untouched, ["unchanged"]);
    cache.setQueryData(catalog, ["previous"]);
    cache.setQueryData(definitions, ["previous definition"]);
    const queryFn = vi
      .fn()
      .mockImplementationOnce(() => new Promise(() => {}))
      .mockResolvedValue(["latest"]);
    const observer = new QueryObserver(cache, {
      queryKey: ["labels", "workspace", "calendar", "project"],
      queryFn,
    });
    const unsubscribe = observer.subscribe(() => {});
    expect(queryFn).toHaveBeenCalledOnce();
    connect();
    TestSocket.instances[0].message("WORKSPACE_LABELS_UPDATED", {
      workspaceId: "workspace",
    });
    await vi.advanceTimersByTimeAsync(0);
    expect(queryFn).toHaveBeenCalledTimes(2);
    expect(cache.getQueryState(catalog)?.isInvalidated).toBe(true);
    expect(cache.getQueryData(catalog)).toEqual(["previous"]);
    expect(cache.getQueryState(definitions)?.isInvalidated).toBe(true);
    expect(cache.getQueryData(definitions)).toEqual(["previous definition"]);
    expect(cache.getQueryState(untouched)?.isInvalidated).toBe(false);
    expect(observer.getCurrentResult().data).toEqual(["latest"]);
    unsubscribe();
  });

  it("keeps the archived board route and refreshes its status on restore", async () => {
    const queryKey = ["workspace-status", "workspace"];
    cache.setQueryData(queryKey, { archived: false });
    const observer = new QueryObserver(cache, {
      queryKey,
      staleTime: Infinity,
      queryFn: vi
        .fn()
        .mockResolvedValueOnce({ archived: true })
        .mockResolvedValue({ archived: false }),
    });
    const unsubscribe = observer.subscribe(() => {});
    connect();
    const socket = TestSocket.instances[0];
    socket.message("WORKSPACE_ACCESS_REVOKED", {
      workspaceId: "workspace",
      reason: "archived",
    });
    await vi.advanceTimersByTimeAsync(0);
    expect(navigate).not.toHaveBeenCalled();
    expect(observer.getCurrentResult().data).toEqual({ archived: true });
    auth.notify.mockClear();
    socket.message("WORKSPACE_RESTORED", { workspaceId: "workspace" });
    await vi.advanceTimersByTimeAsync(0);
    expect(observer.getCurrentResult().data).toEqual({ archived: false });
    expect(auth.notify).toHaveBeenCalledWith("$listOrg");
    unsubscribe();
  });

  it.each([
    "/dashboard/settings/workspace/roles",
    "/dashboard/settings/projects/general",
  ])("redirects a revoked active workspace from %s", (path) => {
    auth.pathname = path;
    connect();
    TestSocket.instances[0].message("WORKSPACE_ACCESS_REVOKED", {
      workspaceId: "workspace",
    });
    expect(navigate).toHaveBeenCalledWith({ to: "/dashboard" });
  });

  it("evicts the current board and leaves its route when access is revoked", () => {
    const revoked = ["workspace-board", "workspace"];
    cache.setQueryData(revoked, { title: "Private" });
    connect();
    TestSocket.instances[0].message("WORKSPACE_ACCESS_REVOKED", {
      workspaceId: "workspace",
    });
    expect(cache.getQueryData(revoked)).toBeUndefined();
    expect(navigate).toHaveBeenCalledWith({ to: "/dashboard" });
  });

  it("refreshes cached label lists after a lost connection", () => {
    const keys = [
      ["labels", "workspace"],
      ["labels", "other", "definitions"],
    ];
    for (const key of keys) cache.setQueryData(key, []);
    connect();
    const first = TestSocket.instances[0];
    first.open();
    for (const key of keys)
      expect(cache.getQueryState(key)?.isInvalidated).toBe(false);
    first.onclose?.();
    vi.advanceTimersByTime(1000);
    TestSocket.instances[1].open();
    for (const key of keys)
      expect(cache.getQueryState(key)?.isInvalidated).toBe(true);
  });

  it("refreshes plugins for one workspace on edits and all workspaces on reconnect", () => {
    const here = ["plugins", "workspace"];
    const other = ["plugins", "other"];
    cache.setQueryData(here, []);
    cache.setQueryData(other, []);
    connect();
    const first = TestSocket.instances[0];
    first.open();
    expect(cache.getQueryState(here)?.isInvalidated).toBe(false);
    first.message("WORKSPACE_PLUGIN_UPDATED", { workspaceId: "workspace" });
    expect(cache.getQueryState(here)?.isInvalidated).toBe(true);
    expect(cache.getQueryState(other)?.isInvalidated).toBe(false);
    first.onclose?.();
    vi.advanceTimersByTime(1000);
    TestSocket.instances[1].open();
    expect(cache.getQueryState(other)?.isInvalidated).toBe(true);
  });

  it("ignores events from an old account without stopping the new account's keepalive", () => {
    const { rerender, unmount } = connect();
    const old = TestSocket.instances[0];
    act(() => old.open());
    auth.userId = "user-b";
    rerender();
    const current = TestSocket.instances[1];
    act(() => {
      current.open();
      old.onclose?.();
      old.onopen?.();
      old.message("NOTIFICATION_CREATED");
      vi.advanceTimersByTime(30_000);
    });
    expect(TestSocket.instances).toHaveLength(2);
    expect(old.close).toHaveBeenCalledOnce();
    expect(old.send).not.toHaveBeenCalled();
    expect(current.send).toHaveBeenCalledWith('{"type":"ping"}');
    expect(cache.getQueryState(notifications)?.isInvalidated).toBe(false);
    current.message("NOTIFICATION_CREATED");
    expect(cache.getQueryState(notifications)?.isInvalidated).toBe(true);
    unmount();
    act(() => current.onclose?.());
    expect(current.close).toHaveBeenCalledOnce();
    expect(vi.getTimerCount()).toBe(0);
  });
  it("cancels reconnects on logout and rejects stale messages from a closed socket", () => {
    const { rerender, unmount } = connect();
    const old = TestSocket.instances[0];
    act(() => {
      old.onclose?.();
      old.message("NOTIFICATION_CREATED");
    });
    expect(cache.getQueryState(notifications)?.isInvalidated).toBe(false);
    expect(vi.getTimerCount()).toBe(1);
    auth.userId = null;
    rerender();
    act(() => vi.advanceTimersByTime(60_000));
    expect(TestSocket.instances).toHaveLength(1);
    auth.userId = "user-b";
    rerender();
    expect(TestSocket.instances).toHaveLength(2);
    unmount();
    expect(vi.getTimerCount()).toBe(0);
  });
  it("keeps retrying through long outages with bounded delays and one timer", () => {
    const { unmount } = connect();
    for (const [retry, delay] of [
      1000, 2000, 4000, 8000, 16000, 30000, 30000, 30000,
    ].entries()) {
      act(() => {
        const current = TestSocket.instances.at(-1);
        current?.onclose?.();
        current?.onclose?.();
        vi.advanceTimersByTime(delay - 1);
      });
      expect(TestSocket.instances).toHaveLength(retry + 1);
      expect(vi.getTimerCount()).toBe(1);
      act(() => vi.advanceTimersByTime(1));
      expect(TestSocket.instances).toHaveLength(retry + 2);
    }
    act(() => {
      const socket = TestSocket.instances.at(-1)!;
      socket.open();
      socket.message("WORKSPACE_ACCESS_SYNC", { workspaceIds: [] });
    });
    expect(navigate).toHaveBeenCalledWith({ to: "/dashboard" });
    unmount();
    expect(vi.getTimerCount()).toBe(0);
  });

  it.each([
    ["no session", { data: null }],
    ["an expired session", { data: null, error: { status: 401 } }],
    [
      "another account's session",
      { data: { session: { id: "session-c" }, user: { id: "user-c" } } },
    ],
  ])(
    "goes to sign-in without signing out when the provider ends its session and the cookie holds %s",
    async (_, result) => {
      auth.getSession.mockResolvedValueOnce(result);
      connect();
      const socket = TestSocket.instances[0];
      act(() => socket.open());
      await act(async () => socket.onclose?.({ code: 4001 }));
      act(() => vi.advanceTimersByTime(60_000));
      expect(cache.getQueryData(notifications)).toBeUndefined();
      expect(auth.signOut).not.toHaveBeenCalled();
      expect(navigate).toHaveBeenCalledWith({ to: "/auth/sign-in" });
      expect(TestSocket.instances).toHaveLength(1);
    },
  );

  it("reconnects when another tab already signed in again", async () => {
    auth.getSession.mockResolvedValueOnce({
      data: { session: { id: "session-b" }, user: { id: "user-a" } },
    });
    connect();
    const socket = TestSocket.instances[0];
    act(() => socket.open());
    await act(async () => socket.onclose?.({ code: 4001 }));
    expect(auth.signOut).not.toHaveBeenCalled();
    expect(cache.getQueryData(notifications)).toEqual(["private"]);
    expect(navigate).not.toHaveBeenCalled();
    expect(TestSocket.instances).toHaveLength(2);
  });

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
    "checks the session again before leaving when the check %s",
    async (_, failCheck) => {
      failCheck();
      connect();
      const socket = TestSocket.instances[0];
      act(() => socket.open());
      await act(async () => socket.onclose?.({ code: 4001 }));
      expect(cache.getQueryData(notifications)).toEqual(["private"]);
      expect(navigate).not.toHaveBeenCalled();
      await act(() => vi.advanceTimersByTimeAsync(1000));
      expect(auth.getSession).toHaveBeenCalledTimes(2);
      expect(cache.getQueryData(notifications)).toBeUndefined();
      expect(navigate).toHaveBeenCalledWith({ to: "/auth/sign-in" });
      expect(TestSocket.instances).toHaveLength(1);
    },
  );

  it("reconnects when the session changes but not on a plain rerender", () => {
    const { rerender } = connect();
    rerender();
    expect(TestSocket.instances).toHaveLength(1);
    auth.sessionId = "session-b";
    rerender();
    expect(TestSocket.instances).toHaveLength(2);
    expect(TestSocket.instances[0].close).toHaveBeenCalledOnce();
  });

  it("keeps users in their current workspace when an inactive membership is revoked", () => {
    auth.workspaceId = "other-workspace";
    const revoked = ["workspace-activity", "workspace"];
    const active = ["workspace-activity", auth.workspaceId];
    cache.setQueryData(revoked, ["private"]);
    cache.setQueryData(active, ["visible"]);
    connect();
    TestSocket.instances[0].message("WORKSPACE_ACCESS_REVOKED", {
      workspaceId: "workspace",
    });
    expect(navigate).not.toHaveBeenCalled();
    expect(cache.getQueryData(revoked)).toBeUndefined();
    expect(cache.getQueryData(active)).toEqual(["visible"]);
    expect(auth.notify).toHaveBeenCalledWith("$listOrg");
    expect(auth.notify).toHaveBeenCalledWith("$activeOrgSignal");
    expect(auth.notify).toHaveBeenCalledWith("$sessionSignal");
  });

  it("restarts an in-flight archive list before it can hide newly archived projects", async () => {
    const queryFn = vi
      .fn()
      .mockImplementationOnce(() => new Promise(() => {}))
      .mockResolvedValue([{ id: "archived" }]);
    const observer = new QueryObserver(cache, {
      queryKey: ["projects", "workspace", "including-archived"],
      queryFn,
    });
    const unsubscribe = observer.subscribe(() => {});
    connect();
    TestSocket.instances[0].message("WORKSPACE_PROJECTS_CHANGED", {
      workspaceId: "workspace",
    });
    await vi.advanceTimersByTimeAsync(0);
    expect(queryFn).toHaveBeenCalledTimes(2);
    expect(observer.getCurrentResult().data).toEqual([{ id: "archived" }]);
    unsubscribe();
  });

  it("refreshes the archive and affected boards without evicting project access", () => {
    const affected = [
      ["projects", "workspace"],
      ["projects", "workspace", "including-archived"],
      ["assigned-tasks", "workspace"],
      ["workspace-activity", "workspace"],
      ["workspace-board", "workspace"],
      ["workspace-board", "other", { scope: "all" }],
    ];
    const other = ["workspace-board", "other", { scope: "workspace" }];
    for (const key of [...affected, other]) cache.setQueryData(key, []);
    connect();
    TestSocket.instances[0].message("WORKSPACE_PROJECTS_CHANGED", {
      workspaceId: "workspace",
    });
    for (const key of affected)
      expect(cache.getQueryState(key)?.isInvalidated).toBe(true);
    expect(cache.getQueryState(other)?.isInvalidated).toBe(false);
    expect(getProjects).not.toHaveBeenCalled();
    expect(navigate).not.toHaveBeenCalled();
  });

  it("marks workspace summaries stale without fetching an uncached project list", () => {
    const affected = [
      ["projects", "workspace"],
      ["assigned-tasks", "workspace"],
      ["search", { workspaceId: "workspace", query: "test" }],
      ["workspace-activity", "workspace"],
      notifications,
    ];
    for (const key of affected) cache.setQueryData(key, []);
    connect();
    TestSocket.instances[0].message("PROJECT_ACCESS_CHANGED", {
      workspaceId: "workspace",
    });
    for (const key of affected)
      expect(cache.getQueryState(key)?.isInvalidated).toBe(true);
    expect(getProjects).not.toHaveBeenCalled();
    expect(navigate).not.toHaveBeenCalled();
  });

  it.each(["PROJECT_ACCESS_CHANGED", "WORKSPACE_ACCESS_SYNC"])(
    "evicts only newly inaccessible projects on %s",
    async (event) => {
      const kept = { id: "kept", workspaceId: "workspace" };
      const removed = { id: "removed", workspaceId: "workspace" };
      cache.setQueryData(["projects", "workspace"], [kept, removed]);
      cache.setQueryData(["project", "kept"], kept);
      cache.setQueryData(["project", "removed"], removed);
      cache.setQueryData(["task", "private"], {
        id: "private",
        projectId: "removed",
      });
      getProjects.mockResolvedValueOnce([kept]);
      connect();
      const socket = TestSocket.instances[0];
      socket.message(
        event,
        event === "WORKSPACE_ACCESS_SYNC"
          ? { workspaceIds: ["workspace"] }
          : { workspaceId: "workspace" },
      );
      await vi.advanceTimersByTimeAsync(0);
      expect(getProjects).toHaveBeenCalledExactlyOnceWith({
        workspaceId: "workspace",
        includeArchived: "true",
      });
      expect(cache.getQueryData(["project", "removed"])).toBeUndefined();
      expect(cache.getQueryData(["task", "private"])).toBeUndefined();
      expect(cache.getQueryData(["project", "kept"])).toEqual(kept);
      expect(navigate).not.toHaveBeenCalled();
    },
  );

  it("keeps project data when the access check fails", async () => {
    const key = ["projects", "workspace", "project"];
    cache.setQueryData(key, { id: "project" });
    getProjects.mockRejectedValueOnce(new Error("Network unavailable"));
    connect();
    TestSocket.instances[0].message("PROJECT_ACCESS_CHANGED", {
      workspaceId: "workspace",
    });
    await vi.advanceTimersByTimeAsync(0);
    expect(getProjects).toHaveBeenCalledOnce();
    expect(cache.getQueryData(key)).toEqual({ id: "project" });
  });

  it("ignores an access check that finishes after the session ends", async () => {
    const key = ["projects", "workspace", "project"];
    cache.setQueryData(key, { id: "project" });
    let finish!: (projects: { id: string }[]) => void;
    getProjects.mockReturnValueOnce(
      new Promise((resolve) => {
        finish = resolve;
      }),
    );
    const { unmount } = connect();
    TestSocket.instances[0].message("PROJECT_ACCESS_CHANGED", {
      workspaceId: "workspace",
    });
    expect(getProjects).toHaveBeenCalledOnce();
    unmount();
    await act(async () => finish([]));
    expect(cache.getQueryData(key)).toEqual({ id: "project" });
  });

  it("redirects after a reconnect snapshot reveals a missed workspace revocation", () => {
    const revoked = ["assigned-tasks", "workspace"];
    cache.setQueryData(revoked, ["private"]);
    connect();
    TestSocket.instances[0].message("WORKSPACE_ACCESS_SYNC", {
      workspaceIds: ["other"],
    });
    expect(navigate).toHaveBeenCalledWith({ to: "/dashboard" });
    expect(cache.getQueryData(revoked)).toBeUndefined();
    expect(auth.notify).toHaveBeenCalledWith("$listOrg");
    expect(auth.notify).toHaveBeenCalledWith("$activeOrgSignal");
  });

  it("clears private caches without signing out after account-wide revocation", () => {
    connect();
    const socket = TestSocket.instances[0];
    socket.message("USER_ACCESS_REVOKED");
    socket.onclose?.();
    expect(cache.getQueryData(notifications)).toBeUndefined();
    expect(auth.signOut).not.toHaveBeenCalled();
    expect(navigate).toHaveBeenCalledExactlyOnceWith({ to: "/auth/sign-in" });
    expect(vi.getTimerCount()).toBe(0);
  });
});
