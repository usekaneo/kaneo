import { QueryClient, QueryObserver } from "@tanstack/react-query";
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
  defaultOptions: { queries: { gcTime: Infinity } },
});
const client = {
  invalidateQueries: vi.fn(cache.invalidateQueries.bind(cache)),
  cancelQueries: vi.fn(cache.cancelQueries.bind(cache)),
  clear: vi.fn(cache.clear.bind(cache)),
  getQueryCache: () => cache.getQueryCache(),
  getQueryData: cache.getQueryData.bind(cache),
  fetchQuery: vi.fn(),
  removeQueries: vi.fn(cache.removeQueries.bind(cache)),
  resetQueries: vi.fn(cache.resetQueries.bind(cache)),
};
const { auth, navigate, evictProject } = vi.hoisted(() => ({
  navigate: vi.fn(),
  evictProject: vi.fn(),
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
vi.mock("@tanstack/react-query", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@tanstack/react-query")>()),
  useQueryClient: () => client,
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
vi.mock("@/lib/evict-project-cache", () => ({
  evictProjectCache: evictProject,
}));
vi.mock("@/lib/refresh-parent-indicators", () => ({
  refreshParentIndicators: vi.fn(),
}));
const cachedProjects = vi.fn(
  (_client: unknown, _workspaceId: string): { id: string }[] => [],
);
vi.mock("@/lib/collect-cached-projects", () => ({
  collectCachedProjects: (client: unknown, workspaceId: string) =>
    cachedProjects(client, workspaceId),
}));
function projectAccessChanged(socket: TestSocket) {
  socket.onmessage?.({
    data: JSON.stringify({
      type: "PROJECT_ACCESS_CHANGED",
      workspaceId: "workspace",
    }),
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
  constructor(public url: string) {
    TestSocket.instances.push(this);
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
    vi.clearAllMocks();
  });
  afterEach(() => {
    cleanup();
    cache.clear();
    vi.useRealTimers();
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
  });
  it("refreshes only the changed workspace's label choices", () => {
    renderHook(useUserWebSocket);
    act(() =>
      TestSocket.instances[0].onmessage?.({
        data: JSON.stringify({
          type: "WORKSPACE_LABELS_UPDATED",
          workspaceId: "workspace",
        }),
      }),
    );
    expect(client.invalidateQueries).toHaveBeenCalledExactlyOnceWith({
      queryKey: ["labels", "workspace"],
    });
  });

  it.each([
    { kind: "catalog", queryKey: ["labels", "workspace"] },
    {
      kind: "calendar",
      queryKey: ["labels", "workspace", "calendar", "project"],
    },
  ])("restarts a pending initial $kind label request", async ({ queryKey }) => {
    const untouched = ["labels", "other", "calendar", "project"];
    cache.setQueryData(untouched, ["unchanged"]);
    const cached = ["labels", "workspace", "calendar", "second"];
    cache.setQueryData(cached, ["previous"]);
    const queryFn = vi
      .fn()
      .mockImplementationOnce(() => new Promise(() => {}))
      .mockResolvedValue(["latest"]);
    const observer = new QueryObserver(cache, { queryKey, queryFn });
    const unsubscribe = observer.subscribe(() => {});
    try {
      expect(queryFn).toHaveBeenCalledOnce();
      renderHook(useUserWebSocket);
      act(() =>
        TestSocket.instances[0].onmessage?.({
          data: JSON.stringify({
            type: "WORKSPACE_LABELS_UPDATED",
            workspaceId: "workspace",
          }),
        }),
      );
      await client.invalidateQueries.mock.results.at(-1)?.value;
      expect(queryFn).toHaveBeenCalledTimes(2);
      expect(cache.getQueryState(cached)?.isInvalidated).toBe(true);
      expect(cache.getQueryData(cached)).toEqual(["previous"]);
      expect(cache.getQueryState(untouched)?.isInvalidated).toBe(false);
      expect(observer.getCurrentResult().data).toEqual(["latest"]);
    } finally {
      unsubscribe();
    }
  });

  it("keeps an archived board open to show its archived state and refreshes on restore", () => {
    renderHook(useUserWebSocket);
    act(() =>
      TestSocket.instances[0].onmessage?.({
        data: JSON.stringify({
          type: "WORKSPACE_ACCESS_REVOKED",
          workspaceId: "workspace",
          reason: "archived",
        }),
      }),
    );
    expect(navigate).not.toHaveBeenCalled();
    expect(client.invalidateQueries).toHaveBeenCalledWith({
      queryKey: ["workspace-status", "workspace"],
    });
    client.invalidateQueries.mockClear();
    act(() =>
      TestSocket.instances[0].onmessage?.({
        data: JSON.stringify({
          type: "WORKSPACE_RESTORED",
          workspaceId: "workspace",
        }),
      }),
    );
    expect(client.invalidateQueries).toHaveBeenCalledWith({
      queryKey: ["workspace-status", "workspace"],
    });
    expect(auth.notify).toHaveBeenCalledWith("$listOrg");
  });
  it.each([
    "/dashboard/settings/workspace/general",
    "/dashboard/settings/workspace/roles",
    "/dashboard/settings/projects/general",
  ])("redirects a revoked active workspace from %s", (path) => {
    auth.pathname = path;
    renderHook(useUserWebSocket);
    act(() =>
      TestSocket.instances[0].onmessage?.({
        data: JSON.stringify({
          type: "WORKSPACE_ACCESS_REVOKED",
          workspaceId: "workspace",
        }),
      }),
    );
    expect(navigate).toHaveBeenCalledWith({ to: "/dashboard" });
  });
  it("clears revoked workspace data from the global user connection", () => {
    const revoked = ["workspace-board", "workspace"];
    cache.setQueryData(revoked, { title: "Private" });
    renderHook(() => useUserWebSocket());
    act(() =>
      TestSocket.instances[0].onmessage?.({
        data: JSON.stringify({
          type: "WORKSPACE_ACCESS_REVOKED",
          workspaceId: "workspace",
          pathname: "",
        }),
      }),
    );
    expect(client.cancelQueries).toHaveBeenCalledOnce();
    expect(client.removeQueries).toHaveBeenCalledOnce();
    expect(cache.getQueryData(revoked)).toBeUndefined();
    expect(navigate).toHaveBeenCalledWith({ to: "/dashboard" });
  });

  it("refetches a workspace's plugins when another member changes them", () => {
    renderHook(useUserWebSocket);
    act(() =>
      TestSocket.instances[0].onmessage?.({
        data: JSON.stringify({
          type: "WORKSPACE_PLUGIN_UPDATED",
          workspaceId: "workspace",
          pluginId: "progress",
          enabled: false,
        }),
      }),
    );
    expect(client.invalidateQueries).toHaveBeenCalledWith({
      queryKey: ["plugins", "workspace"],
    });
  });

  it("refetches plugins after reconnecting, since updates sent while offline are lost", () => {
    renderHook(useUserWebSocket);
    const first = TestSocket.instances[0];
    act(() => first.open());
    expect(client.invalidateQueries).not.toHaveBeenCalled();
    act(() => {
      first.onclose?.();
      vi.runOnlyPendingTimers();
    });
    const second = TestSocket.instances[1];
    act(() => second.open());
    expect(client.invalidateQueries).toHaveBeenCalledWith({
      queryKey: ["plugins"],
    });
  });

  it("ignores events from an old account without stopping the new account's keepalive", () => {
    const { rerender, unmount } = renderHook(useUserWebSocket);
    const old = TestSocket.instances[0];
    act(() => old.open());
    auth.userId = "user-b";
    rerender();
    const current = TestSocket.instances[1];
    act(() => {
      current.open();
      old.onclose?.();
      old.onopen?.();
      old.onmessage?.({
        data: JSON.stringify({ type: "NOTIFICATION_CREATED" }),
      });
      vi.advanceTimersByTime(30_000);
    });
    expect(TestSocket.instances).toHaveLength(2);
    expect(old.close).toHaveBeenCalledOnce();
    expect(old.send).not.toHaveBeenCalled();
    expect(current.send).toHaveBeenCalledWith('{"type":"ping"}');
    expect(client.invalidateQueries).not.toHaveBeenCalled();
    act(() =>
      current.onmessage?.({
        data: JSON.stringify({ type: "NOTIFICATION_CREATED" }),
      }),
    );
    expect(client.invalidateQueries).toHaveBeenCalledWith({
      queryKey: ["notifications"],
    });
    unmount();
    act(() => current.onclose?.());
    expect(current.close).toHaveBeenCalledOnce();
    expect(vi.getTimerCount()).toBe(0);
  });
  it("cancels reconnects on logout and rejects stale messages from a closed socket", () => {
    const { rerender, unmount } = renderHook(useUserWebSocket);
    const old = TestSocket.instances[0];
    act(() => {
      old.onclose?.();
      old.onmessage?.({
        data: JSON.stringify({ type: "NOTIFICATION_CREATED" }),
      });
    });
    expect(client.invalidateQueries).not.toHaveBeenCalled();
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
    const { unmount } = renderHook(useUserWebSocket);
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
      socket.onmessage?.({
        data: JSON.stringify({
          type: "WORKSPACE_ACCESS_SYNC",
          workspaceIds: [],
        }),
      });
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
      renderHook(useUserWebSocket);
      const socket = TestSocket.instances[0];
      act(() => socket.open());
      await act(async () => socket.onclose?.({ code: 4001 }));
      act(() => vi.advanceTimersByTime(60_000));
      expect(client.clear).toHaveBeenCalledOnce();
      expect(auth.signOut).not.toHaveBeenCalled();
      expect(navigate).toHaveBeenCalledWith({ to: "/auth/sign-in" });
      expect(TestSocket.instances).toHaveLength(1);
    },
  );

  it("reconnects when another tab already signed in again", async () => {
    auth.getSession.mockResolvedValueOnce({
      data: { session: { id: "session-b" }, user: { id: "user-a" } },
    });
    renderHook(useUserWebSocket);
    const socket = TestSocket.instances[0];
    act(() => socket.open());
    await act(async () => socket.onclose?.({ code: 4001 }));
    expect(auth.signOut).not.toHaveBeenCalled();
    expect(client.clear).not.toHaveBeenCalled();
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
      renderHook(useUserWebSocket);
      const socket = TestSocket.instances[0];
      act(() => socket.open());
      await act(async () => socket.onclose?.({ code: 4001 }));
      expect(client.clear).not.toHaveBeenCalled();
      expect(navigate).not.toHaveBeenCalled();
      await act(() => vi.advanceTimersByTimeAsync(1000));
      expect(auth.getSession).toHaveBeenCalledTimes(2);
      expect(client.clear).toHaveBeenCalledOnce();
      expect(navigate).toHaveBeenCalledWith({ to: "/auth/sign-in" });
      expect(TestSocket.instances).toHaveLength(1);
    },
  );

  it("reconnects when the session changes but not on a plain rerender", () => {
    const { rerender } = renderHook(useUserWebSocket);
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
    renderHook(() => useUserWebSocket());
    TestSocket.instances[0].onmessage?.({
      data: JSON.stringify({
        type: "WORKSPACE_ACCESS_REVOKED",
        workspaceId: "workspace",
        pathname: "",
      }),
    });
    expect(navigate).not.toHaveBeenCalled();
    expect(client.removeQueries).toHaveBeenCalledOnce();
    expect(cache.getQueryData(revoked)).toBeUndefined();
    expect(cache.getQueryData(active)).toEqual(["visible"]);
    expect(auth.notify).toHaveBeenCalledWith("$listOrg");
    expect(auth.notify).toHaveBeenCalledWith("$activeOrgSignal");
    expect(auth.notify).toHaveBeenCalledWith("$sessionSignal");
  });

  it("refreshes project lists in every tab after a project access change", () => {
    renderHook(useUserWebSocket);
    act(() => projectAccessChanged(TestSocket.instances[0]));
    for (const queryKey of [
      ["projects", "workspace"],
      ["assigned-tasks", "workspace"],
      ["search", { workspaceId: "workspace" }],
      ["workspace-activity", "workspace"],
      ["notifications"],
    ])
      expect(client.invalidateQueries).toHaveBeenCalledWith({ queryKey });
    expect(client.fetchQuery).not.toHaveBeenCalled();
    expect(evictProject).not.toHaveBeenCalled();
    expect(client.removeQueries).not.toHaveBeenCalled();
    expect(navigate).not.toHaveBeenCalled();
  });

  it("evicts cached data for projects that left the refreshed list", async () => {
    cachedProjects.mockReturnValueOnce([{ id: "kept" }, { id: "removed" }]);
    client.fetchQuery.mockResolvedValueOnce([{ id: "kept" }, { id: "added" }]);
    renderHook(useUserWebSocket);
    await act(async () => projectAccessChanged(TestSocket.instances[0]));
    expect(cachedProjects).toHaveBeenCalledWith(client, "workspace");
    expect(client.fetchQuery).toHaveBeenCalledWith(
      expect.objectContaining({
        queryKey: ["projects", "workspace", "including-archived"],
      }),
    );
    expect(evictProject).toHaveBeenCalledOnce();
    expect(evictProject).toHaveBeenCalledWith(client, "removed");
    expect(client.invalidateQueries).toHaveBeenCalledWith({
      queryKey: ["notifications"],
    });
    expect(navigate).not.toHaveBeenCalled();
  });

  it("keeps project caches when the project list refresh fails", async () => {
    cachedProjects.mockReturnValueOnce([{ id: "project" }]);
    client.fetchQuery.mockRejectedValueOnce(new Error("Network unavailable"));
    renderHook(useUserWebSocket);
    await act(async () => projectAccessChanged(TestSocket.instances[0]));
    expect(client.fetchQuery).toHaveBeenCalledOnce();
    expect(evictProject).not.toHaveBeenCalled();
  });

  it("ignores a project list refresh that finishes after the session ends", async () => {
    let finish!: (projects: { id: string }[]) => void;
    cachedProjects.mockReturnValueOnce([{ id: "project" }]);
    client.fetchQuery.mockReturnValueOnce(
      new Promise((resolve) => {
        finish = resolve;
      }),
    );
    const { unmount } = renderHook(useUserWebSocket);
    act(() => projectAccessChanged(TestSocket.instances[0]));
    unmount();
    await act(async () => finish([]));
    expect(evictProject).not.toHaveBeenCalled();
  });

  it("reconciles cached projects when a reconnect snapshot arrives", async () => {
    cachedProjects.mockReturnValueOnce([{ id: "kept" }, { id: "revoked" }]);
    client.fetchQuery.mockResolvedValueOnce([{ id: "kept" }]);
    renderHook(useUserWebSocket);
    await act(async () =>
      TestSocket.instances[0].onmessage?.({
        data: JSON.stringify({
          type: "WORKSPACE_ACCESS_SYNC",
          workspaceIds: ["workspace"],
        }),
      }),
    );
    expect(cachedProjects).toHaveBeenCalledWith(client, "workspace");
    expect(evictProject).toHaveBeenCalledWith(client, "revoked");
    expect(evictProject).toHaveBeenCalledOnce();
  });

  it("redirects after a reconnect snapshot reveals a missed workspace revocation", () => {
    const revoked = ["assigned-tasks", "workspace"];
    cache.setQueryData(revoked, ["private"]);
    renderHook(useUserWebSocket);
    act(() =>
      TestSocket.instances[0].onmessage?.({
        data: JSON.stringify({
          type: "WORKSPACE_ACCESS_SYNC",
          workspaceIds: ["other"],
        }),
      }),
    );
    expect(navigate).toHaveBeenCalledWith({ to: "/dashboard" });
    expect(client.removeQueries).toHaveBeenCalledOnce();
    expect(cache.getQueryData(revoked)).toBeUndefined();
    expect(auth.notify).toHaveBeenCalledWith("$listOrg");
    expect(auth.notify).toHaveBeenCalledWith("$activeOrgSignal");
  });
});

it("clears all private caches without signing out after account-wide revocation", async () => {
  vi.stubGlobal("WebSocket", TestSocket);
  auth.userId = "user-a";
  renderHook(useUserWebSocket);
  const socket = TestSocket.instances.at(-1)!;
  socket.onmessage?.({ data: JSON.stringify({ type: "USER_ACCESS_REVOKED" }) });
  socket.onclose?.();
  await Promise.resolve();
  expect(client.clear).toHaveBeenCalled();
  expect(auth.signOut).not.toHaveBeenCalled();
  expect(navigate).toHaveBeenCalledWith({ to: "/auth/sign-in" });
  cleanup();
  vi.unstubAllGlobals();
});
