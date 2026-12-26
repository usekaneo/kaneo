import {
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
  type MockInstance,
  vi,
} from "vite-plus/test";

vi.mock("@/lib/auth-client", () => ({
  authClient: {
    useSession: () => ({ data: { user: { id: "user-1" } } }),
  },
}));

import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, renderHook } from "@testing-library/react";
import { createElement, type ReactNode } from "react";
import { useProjectWebSocket } from "./use-project-websocket";

type Socket = {
  onopen: (() => void) | null;
  onmessage: ((event: { data: string }) => void) | null;
  onclose: (() => void) | null;
  onerror: (() => void) | null;
  readyState: number;
  send: ReturnType<typeof vi.fn>;
  close: ReturnType<typeof vi.fn>;
};

describe("useProjectWebSocket relation invalidation", () => {
  let socket: Socket;
  let client: QueryClient;
  let invalidate: MockInstance<QueryClient["invalidateQueries"]>;

  function mount() {
    client = new QueryClient();
    invalidate = vi
      .spyOn(client, "invalidateQueries")
      .mockResolvedValue(undefined);

    renderHook(() => useProjectWebSocket("project-1"), {
      wrapper: ({ children }: { children: ReactNode }) =>
        createElement(QueryClientProvider, { client }, children),
    });
  }

  function receive(message: Record<string, unknown>) {
    socket.onmessage?.({ data: JSON.stringify(message) });
  }

  function invalidatedKeys() {
    return invalidate.mock.calls.map((call) =>
      JSON.stringify(call[0]?.queryKey),
    );
  }

  const projectRelationsKey = JSON.stringify([
    "task-relations",
    "project",
    "project-1",
  ]);

  beforeEach(() => {
    vi.stubEnv("VITE_API_URL", "http://localhost:1337");
    socket = {
      onopen: null,
      onmessage: null,
      onclose: null,
      onerror: null,
      readyState: 1,
      send: vi.fn(),
      close: vi.fn(),
    };
    // `new WebSocket(url)` needs a constructible mock, so this cannot be an
    // arrow function.
    vi.stubGlobal(
      "WebSocket",
      Object.assign(
        vi.fn(function mockWebSocket() {
          return socket;
        }),
        { OPEN: 1 },
      ),
    );
    mount();
  });

  afterEach(() => {
    cleanup();
    client.clear();
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
  });

  // A relation changed while the socket was down sends no message once it is
  // back, so reconnecting refetches the hierarchy along with the board.
  it("refreshes the project relations when the socket opens", async () => {
    socket.onopen?.();
    await Promise.resolve();

    expect(invalidatedKeys()).toContain(projectRelationsKey);
  });

  it("refreshes the project relations while polling without a socket", () => {
    vi.useFakeTimers();
    try {
      for (let attempt = 0; attempt <= 5; attempt++) {
        socket.onclose?.();
        vi.advanceTimersByTime(20_000);
      }
      invalidate.mockClear();

      vi.advanceTimersByTime(30_000);

      expect(invalidatedKeys()).toContain(projectRelationsKey);
    } finally {
      vi.useRealTimers();
    }
  });

  // A linked task that is closed but cached would otherwise reopen on its old
  // relations, since queries default to refetchOnMount: false.
  it("refreshes the project hierarchy and both closed endpoints on a relation change", () => {
    receive({
      type: "TASK_RELATION_UPDATED",
      projectId: "project-1",
      sourceTaskId: "task-1",
      targetTaskId: "task-2",
    });

    expect(invalidatedKeys()).toContain(projectRelationsKey);
    for (const taskId of ["task-1", "task-2"]) {
      expect(invalidate).toHaveBeenCalledWith({
        queryKey: ["task-relations", taskId],
        refetchType: "all",
      });
    }
  });

  it("refreshes the child from a cross-project event without a parent ID", () => {
    receive({
      type: "TASK_RELATION_UPDATED",
      projectId: "project-1",
      taskId: "child",
      targetTaskId: "child",
    });

    expect(invalidate).toHaveBeenCalledWith({
      queryKey: ["task-relations", "child"],
      refetchType: "all",
    });
    expect(invalidatedKeys()).toContain(projectRelationsKey);
  });

  it("refreshes the project relations when a task is deleted", () => {
    receive({ type: "TASK_DELETED", projectId: "project-1", taskId: "task-1" });

    expect(invalidatedKeys()).toContain(projectRelationsKey);
  });

  it("refreshes cached task relations when a linked task moves", async () => {
    invalidate.mockRestore();
    const hierarchy = ["task-relations", "project", "project-1"];
    client.setQueryData(hierarchy, []);
    const fetchRelations = vi
      .fn()
      .mockResolvedValue([
        { sourceTaskId: "parent", targetTaskId: "child", projectId: "old" },
      ]);
    await client.fetchQuery({
      queryKey: ["task-relations", "parent"],
      queryFn: fetchRelations,
    });
    fetchRelations.mockResolvedValue([
      { sourceTaskId: "parent", targetTaskId: "child", projectId: "new" },
    ]);

    receive({ type: "TASK_MOVED", projectId: "project-1", taskId: "child" });
    expect(client.getQueryState(hierarchy)?.isInvalidated).toBe(true);

    await vi.waitFor(() => {
      expect(client.getQueryData(["task-relations", "parent"])).toEqual([
        { sourceTaskId: "parent", targetTaskId: "child", projectId: "new" },
      ]);
    });
  });

  // The API publishes task-relation.refresh on every status change, and the
  // socket relays it as TASK_RELATION_UPDATED with no endpoint ids. That
  // stales the per-task queries, whose responses embed each linked task's
  // status, but not the project query, which returns edges alone.
  it("refreshes task relations but leaves the project hierarchy current on status changes", () => {
    invalidate.mockRestore();
    const task = ["task-relations", "task-9"];
    const hierarchy = ["task-relations", "project", "project-1"];
    client.setQueryData(task, []);
    client.setQueryData(hierarchy, []);

    receive({ type: "TASK_RELATION_UPDATED", projectId: "project-1" });

    expect(client.getQueryState(task)?.isInvalidated).toBe(true);
    expect(client.getQueryState(hierarchy)?.isInvalidated).toBe(false);
  });

  // Creating a task inserts no relation: a subtask is a create followed by a
  // separate relation mutation, which emits its own event.
  it.each([
    "TASK_CREATED",
    "TASK_UPDATED",
    "TASK_LABEL_UPDATED",
    "COMMENT_UPDATED",
  ])("leaves the project relations alone on %s", (type) => {
    receive({ type, projectId: "project-1", taskId: "task-1" });

    expect(invalidatedKeys()).not.toContain(projectRelationsKey);
  });

  it("ignores a malformed message", () => {
    expect(() => socket.onmessage?.({ data: "{not json" })).not.toThrow();
  });
});
