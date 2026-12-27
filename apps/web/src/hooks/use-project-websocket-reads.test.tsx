import {
  QueryClient,
  QueryClientProvider,
  QueryObserver,
} from "@tanstack/react-query";
import { act, cleanup, renderHook } from "@testing-library/react";
import type { PropsWithChildren } from "react";
import { afterEach, beforeEach, expect, it, vi } from "vite-plus/test";
import useGetCustomFieldFilterValues from "./queries/custom-field/use-get-custom-field-filter-values";
import useGetCustomFieldValuesByProject from "./queries/custom-field/use-get-custom-field-values-by-project";
import useGetProjectTaskRelations from "./queries/task-relation/use-get-project-task-relations";
import { useProjectWebSocket } from "./use-project-websocket";

const { auth, navigate } = vi.hoisted(() => ({
  auth: { id: "first" },
  navigate: vi.fn(),
}));
vi.mock("@tanstack/react-router", () => ({ useNavigate: () => navigate }));
vi.mock("@/lib/auth-client", () => ({
  authClient: {
    getSession: async () => ({ data: null }),
    useSession: () => ({
      data: { user: { id: auth.id }, session: { id: auth.id } },
    }),
  },
}));

class Socket {
  static current: Socket;
  onmessage?: (event: { data: string }) => void;
  onclose?: (event: { code: number; reason?: string }) => void;
  onopen?: () => void;
  constructor() {
    Socket.current = this;
  }
  close() {}
  sendChange(taskId: string, type = "TASK_DELETED") {
    this.onmessage?.({
      data: JSON.stringify({ type, taskId, projectId: "p" }),
    });
  }
}

let client: QueryClient;
beforeEach(() => {
  vi.useFakeTimers();
  vi.stubGlobal("WebSocket", Socket);
  auth.id = "first";
  client = new QueryClient({
    defaultOptions: {
      queries: { retry: false, gcTime: Infinity, staleTime: Infinity },
    },
  });
});
afterEach(() => {
  cleanup();
  client.clear();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

function wrapper({ children }: PropsWithChildren) {
  return <QueryClientProvider client={client}>{children}</QueryClientProvider>;
}

function connect() {
  return renderHook(() => useProjectWebSocket("p"), { wrapper });
}

function observe(queryKey: string[], cached = true) {
  if (cached) client.setQueryData(queryKey, [{ id: "cached" }]);
  const respond: ((result: unknown[] | Error) => void)[] = [];
  const observer = new QueryObserver(client, {
    queryKey,
    refetchOnMount: ({ state }) => state.isInvalidated,
    queryFn: () =>
      new Promise<unknown[]>((resolve, reject) => {
        respond.push((result) =>
          result instanceof Error ? reject(result) : resolve(result),
        );
      }),
  });
  const stop = observer.subscribe(() => {});
  return { respond, stop, data: () => client.getQueryData(queryKey) };
}

const fields = ["custom-field-values", "p"];
const filters = ["custom-field-filter-values", "p"];
const hierarchy = ["task-relations", "project", "p"];

it("refreshes each active list immediately and once more for a burst during the first load", async () => {
  const values = observe(fields, false);
  const choices = observe(filters, false);
  const edges = observe(hierarchy, false);
  const views = [values, choices, edges];
  function reply(request: number, value: string, parent: string) {
    const field = { fieldId: "size", fieldName: "Size", fieldType: "text" };
    values.respond[request]([{ ...field, id: "v", taskId: "b", value }]);
    choices.respond[request]([{ ...field, values: [value] }]);
    edges.respond[request]([
      {
        id: parent,
        sourceTaskId: parent,
        targetTaskId: "b",
        relationType: "subtask",
      },
    ]);
  }
  connect();
  Socket.current.sendChange("a");
  for (const view of views) expect(view.respond).toHaveLength(2);
  for (let i = 1; i < 100; i++) Socket.current.sendChange(String(i));
  for (const view of views) expect(view.respond).toHaveLength(2);
  reply(0, "S", "first");
  await vi.advanceTimersByTimeAsync(150);
  for (const view of views) {
    expect(view.data()).toBeUndefined();
    expect(view.respond).toHaveLength(3);
  }
  reply(2, "L", "latest");
  await vi.advanceTimersByTimeAsync(0);
  reply(1, "M", "earlier");
  await vi.advanceTimersByTimeAsync(500);
  expect(values.data()).toMatchObject([{ taskId: "b", value: "L" }]);
  expect(choices.data()).toMatchObject([{ fieldId: "size", values: ["L"] }]);
  expect(edges.data()).toMatchObject([
    { sourceTaskId: "latest", targetTaskId: "b" },
  ]);
  for (const view of views) view.stop();
});

it("starts a later edit immediately even when the previous burst read is slow", async () => {
  const values = observe(fields);
  const edges = observe(hierarchy);
  connect();
  const edit = () =>
    Socket.current.sendChange("a", "TASK_CUSTOM_FIELD_UPDATED");
  edit();
  edit();
  await vi.advanceTimersByTimeAsync(300);
  expect(values.respond).toHaveLength(2);
  edit();
  expect(values.respond).toHaveLength(3);
  values.respond[2]([{ value: "latest" }]);
  await vi.advanceTimersByTimeAsync(0);
  values.respond[1]([{ value: "late" }]);
  await vi.advanceTimersByTimeAsync(500);
  expect(values.data()).toEqual([{ value: "latest" }]);
  expect(edges.respond).toHaveLength(0);
  values.stop();
  edges.stop();
});

it("leaves a closed view invalidated for its next mount", async () => {
  const values = observe(fields);
  connect();
  Socket.current.sendChange("a");
  Socket.current.sendChange("b");
  values.stop();
  values.respond[0]([{ value: "obsolete" }]);
  await vi.advanceTimersByTimeAsync(500);
  expect(values.respond).toHaveLength(1);
  expect(client.getQueryState(fields)?.isInvalidated).toBe(true);
  const reopened = observe(fields, false);
  expect(reopened.respond).toHaveLength(1);
  reopened.stop();
});

it("reconciles an unfinished first load when a burst spans a disconnect", async () => {
  const edges = observe(hierarchy, false);
  connect();
  Socket.current.sendChange("a");
  Socket.current.sendChange("b");
  Socket.current.onclose?.({ code: 1006 });
  await vi.advanceTimersByTimeAsync(1000);
  const beforeReconnect = edges.respond.length;
  expect(beforeReconnect).toBe(3);
  Socket.current.onopen?.();
  await vi.advanceTimersByTimeAsync(0);
  expect(edges.respond).toHaveLength(beforeReconnect + 1);
  edges.respond[beforeReconnect]([{ id: "reconnected" }]);
  await vi.advanceTimersByTimeAsync(0);
  edges.respond[beforeReconnect - 1]([{ id: "before-disconnect" }]);
  await vi.advanceTimersByTimeAsync(0);
  expect(edges.data()).toEqual([{ id: "reconnected" }]);
  edges.stop();
});

it.each(["unmount", "session change", "session ended"])(
  "drops scheduled and in-flight reads on %s",
  async (action) => {
    const values = observe(fields);
    const edges = observe(hierarchy);
    const hook = connect();
    Socket.current.sendChange("a");
    Socket.current.sendChange("b", "TASK_CUSTOM_FIELD_UPDATED");
    const expected = [
      { id: action === "session change" ? "new-session" : "cached" },
    ];
    if (action === "unmount") hook.unmount();
    else if (action === "session ended")
      Socket.current.onclose?.({ code: 4001 });
    else {
      auth.id = "next";
      hook.rerender();
      client.setQueryData(hierarchy, expected);
    }
    edges.respond[0]([{ id: "previous-session" }]);
    await vi.advanceTimersByTimeAsync(500);
    expect(edges.data()).toEqual(expected);
    expect(values.respond).toHaveLength(1);
    expect(client.getQueryState(fields)?.isInvalidated).toBe(true);
    values.stop();
    edges.stop();
  },
);

it("clears queued reads as soon as the workspace revokes access", async () => {
  const values = observe(fields);
  connect();
  Socket.current.sendChange("a");
  Socket.current.sendChange("b");
  Socket.current.onclose?.({ code: 1008, reason: "Workspace access revoked" });
  expect(vi.getTimerCount()).toBe(0);
  values.respond[0]([{ id: "revoked" }]);
  await vi.advanceTimersByTimeAsync(500);
  expect(values.respond).toHaveLength(1);
  expect(values.data()).toBeUndefined();
  values.stop();
});

it("keeps refreshing during continuous edits and lands the last one", async () => {
  const values = observe(fields);
  connect();
  for (let i = 0; i < 32; i++) {
    Socket.current.sendChange(String(i), "TASK_CUSTOM_FIELD_UPDATED");
    await vi.advanceTimersByTimeAsync(25);
  }
  expect(values.respond).toHaveLength(2);
  await vi.advanceTimersByTimeAsync(100);
  expect(values.respond).toHaveLength(3);
  values.respond[2]([{ value: "last" }]);
  await vi.advanceTimersByTimeAsync(0);
  expect(values.data()).toEqual([{ value: "last" }]);
  values.stop();
});

it("does not restart or cancel a newer local refresh", async () => {
  const values = observe(fields);
  const hook = connect();
  Socket.current.sendChange("a");
  Socket.current.sendChange("b");
  void client.invalidateQueries({ queryKey: fields });
  await vi.advanceTimersByTimeAsync(300);
  expect(values.respond).toHaveLength(2);
  hook.unmount();
  values.respond[1]([{ value: "local" }]);
  await vi.advanceTimersByTimeAsync(0);
  expect(values.data()).toEqual([{ value: "local" }]);
  values.stop();
});

async function overlapLocalRead() {
  const edges = observe(hierarchy);
  const socket = connect();
  Socket.current.sendChange("a");
  Socket.current.sendChange("b");
  await vi.advanceTimersByTimeAsync(28);
  const local = client.refetchQueries({ queryKey: hierarchy });
  await vi.advanceTimersByTimeAsync(126);
  expect(edges.respond).toHaveLength(2);
  return { edges, socket, local };
}

it.each(["success", "failure"])(
  "runs the missing refresh once after an overlapping local read fails (final %s)",
  async (outcome) => {
    const { edges, local } = await overlapLocalRead();
    edges.respond[1](new Error("Local read failed"));
    await local;
    expect(edges.respond).toHaveLength(3);
    const latest = [{ sourceTaskId: "new-parent", targetTaskId: "child" }];
    const success = outcome === "success";
    edges.respond[2](success ? latest : new Error("Still offline"));
    await vi.advanceTimersByTimeAsync(1000);
    expect(edges.respond).toHaveLength(3);
    expect(edges.data()).toEqual(success ? latest : [{ id: "cached" }]);
    expect(client.getQueryState(hierarchy)?.isInvalidated).toBe(!success);
    edges.stop();
  },
);

it.each(["success", "unmount", "inactive", "session ended"])(
  "drops the waiting refresh on %s during an overlapping local read",
  async (action) => {
    const { edges, socket, local } = await overlapLocalRead();
    if (action === "unmount") socket.unmount();
    if (action === "inactive") edges.stop();
    if (action === "session ended") Socket.current.onclose?.({ code: 4001 });
    const latest = [{ id: "local" }];
    edges.respond[1](action === "success" ? latest : new Error("Offline"));
    await local;
    await vi.advanceTimersByTimeAsync(1000);
    expect(edges.respond).toHaveLength(2);
    if (action === "success") expect(edges.data()).toEqual(latest);
    edges.stop();
  },
);

it.each([401, 403, 404])(
  "keeps a local hierarchy HTTP %i without another read",
  async (status) => {
    let respond!: (result: Response) => void;
    const request = vi.fn<typeof fetch>(
      () =>
        new Promise((resolve) => {
          respond = resolve;
        }),
    );
    vi.stubGlobal("fetch", request);
    client.setQueryData(hierarchy, []);
    renderHook(
      () => {
        useProjectWebSocket("p");
        useGetProjectTaskRelations("p");
      },
      { wrapper },
    );
    await act(async () => {
      Socket.current.sendChange("a");
      Socket.current.sendChange("b");
      const local = client.refetchQueries({ queryKey: hierarchy });
      await vi.advanceTimersByTimeAsync(150);
      respond(Response.json({ message: "Denied" }, { status }));
      await local;
    });
    expect(request).toHaveBeenCalledTimes(2);
    expect(client.getQueryState(hierarchy)?.error).toMatchObject({ status });
  },
);

it("does not run a queued refresh against a new cache entry with the same key", async () => {
  const old = observe(filters);
  connect();
  Socket.current.sendChange("a");
  Socket.current.sendChange("b");
  client.clear();
  old.stop();
  const next = observe(filters);
  await client.invalidateQueries({ queryKey: filters, refetchType: "none" });
  await vi.advanceTimersByTimeAsync(300);
  expect(next.respond).toHaveLength(0);
  next.stop();
});

it("keeps a failed refresh stale without accepting a superseded response", async () => {
  const values = observe(fields);
  connect();
  Socket.current.sendChange("a");
  Socket.current.sendChange("b");
  await vi.advanceTimersByTimeAsync(100);
  const error = new Error("Offline");
  values.respond[1](error);
  await vi.advanceTimersByTimeAsync(0);
  values.respond[0]([{ value: "obsolete" }]);
  await vi.advanceTimersByTimeAsync(300);
  expect(client.getQueryState(fields)).toMatchObject({
    status: "error",
    error,
    isInvalidated: true,
    data: [{ id: "cached" }],
  });
  Socket.current.sendChange("c");
  values.respond[2]([{ value: "fresh" }]);
  await vi.advanceTimersByTimeAsync(0);
  expect(values.data()).toEqual([{ value: "fresh" }]);
  values.stop();
});

it("keeps a first hierarchy load pending while a fresh read is queued", async () => {
  vi.stubGlobal(
    "fetch",
    vi.fn<typeof fetch>(() => new Promise(() => {})),
  );
  const { result } = renderHook(
    () => {
      useProjectWebSocket("p");
      return {
        list: useGetProjectTaskRelations("p").isLoading,
        disabled: useGetProjectTaskRelations("").isLoading,
      };
    },
    { wrapper },
  );
  await act(async () => {
    Socket.current.sendChange("a");
    Socket.current.sendChange("b");
    await vi.advanceTimersByTimeAsync(25);
  });
  expect(result.current).toEqual({ list: true, disabled: false });
  vi.mocked(fetch).mockResolvedValueOnce(Response.json([]));
  await act(async () => vi.advanceTimersByTimeAsync(150));
  expect(result.current.list).toBe(false);
});

it("aborts superseded HTTP reads and releases the final ones on unmount", async () => {
  const request = vi.fn<typeof fetch>(() => new Promise(() => {}));
  vi.stubGlobal("fetch", request);
  for (const key of [fields, filters, hierarchy]) client.setQueryData(key, []);
  const { unmount } = renderHook(
    () => {
      useProjectWebSocket("p");
      useGetCustomFieldValuesByProject("p");
      useGetCustomFieldFilterValues("p");
      useGetProjectTaskRelations("p");
    },
    { wrapper },
  );
  act(() => Socket.current.sendChange("a"));
  expect(request).toHaveBeenCalledTimes(3);
  act(() => Socket.current.sendChange("b"));
  for (const [, init] of request.mock.calls) {
    expect(init?.credentials).toBe("include");
    expect(init?.signal?.aborted).toBe(true);
  }
  await act(async () => vi.advanceTimersByTimeAsync(150));
  expect(request).toHaveBeenCalledTimes(6);
  const latest = request.mock.calls.slice(3).map(([, init]) => init?.signal);
  for (const signal of latest) expect(signal?.aborted).toBe(false);
  unmount();
  for (const signal of latest) expect(signal?.aborted).toBe(true);
});
