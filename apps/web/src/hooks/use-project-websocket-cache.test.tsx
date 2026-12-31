import {
  QueryClient,
  QueryClientProvider,
  QueryObserver,
} from "@tanstack/react-query";
import { act, cleanup, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vite-plus/test";
import { markBoardCacheChanged } from "@/lib/board-cache-version";
import type { ProjectWithTasks } from "@/types/project";
import { useProjectWebSocket } from "./use-project-websocket";

let client: QueryClient;
const previewKey = ["integration-sync-preview", "p", "github"];
const boardKey = ["tasks", "p"];
const sample = { matchingTasks: [{ id: "a", title: "Old" }], pausedTasks: [] };
const hierarchy = ["task-relations", "project", "p"];
const { getTask } = vi.hoisted(() => ({ getTask: vi.fn() }));
vi.mock("@tanstack/react-router", () => ({ useNavigate: () => vi.fn() }));
vi.mock("@/lib/auth-client", () => ({
  authClient: { useSession: () => ({ data: { user: { id: "u" } } }) },
}));
vi.mock("@/fetchers/task/get-task", () => ({ default: getTask }));
vi.mock("@/fetchers/label/get-labels-by-task", () => ({
  default: () => Promise.resolve([]),
}));
vi.mock("@/fetchers/external-link/get-external-links", () => ({
  default: () => Promise.resolve([]),
}));

class Socket {
  static current: Socket;
  onopen: (() => void) | null = null;
  onclose: (() => void) | null = null;
  onmessage: ((event: { data: string }) => void) | null = null;
  close() {}
  constructor() {
    Socket.current = this;
  }
  message(type: string, rest: Record<string, unknown>) {
    this.onmessage?.({
      data: JSON.stringify({ type, projectId: "p", ...rest }),
    });
  }
}

beforeEach(() => {
  vi.stubGlobal("WebSocket", Socket);
  client = new QueryClient({
    defaultOptions: { queries: { gcTime: Infinity, retry: false } },
  });
  client.setQueryData(boardKey, {
    id: "p",
    columns: [
      {
        id: "todo",
        slug: "todo",
        tasks: [{ id: "a", projectId: "p", status: "todo", position: 0 }],
      },
      { id: "doing", slug: "doing", tasks: [] },
    ],
    plannedTasks: [],
    archivedTasks: [],
  });
  getTask.mockReset();
});

afterEach(() => {
  cleanup();
  client.clear();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

function connect() {
  renderHook(() => useProjectWebSocket("p"), {
    wrapper: ({ children }) => (
      <QueryClientProvider client={client}>{children}</QueryClientProvider>
    ),
  });
}

function deferTask() {
  let finish!: (value: unknown) => void;
  getTask.mockReturnValueOnce(
    new Promise((resolve) => {
      finish = resolve;
    }),
  );
  return finish;
}

function startBoardLoad() {
  const snapshot = client.getQueryData(boardKey);
  let finish!: () => void;
  const pending = new Promise((resolve) => {
    finish = () => resolve(snapshot);
  });
  const load = vi.fn().mockReturnValueOnce(pending).mockResolvedValue(snapshot);
  const observer = new QueryObserver(client, {
    queryKey: boardKey,
    queryFn: load,
  });
  const stop = observer.subscribe(() => {});
  expect(load).toHaveBeenCalledOnce();
  return { load, finish, stop };
}

const statusChange = { taskId: "a", statusChangeId: "edit-1" };
const statusRelation = {
  taskId: "",
  statusTaskId: statusChange.taskId,
  statusChangeId: statusChange.statusChangeId,
};

function observe(queryKey: string[], queryFn: () => Promise<unknown>) {
  return new QueryObserver(client, {
    queryKey,
    queryFn,
    staleTime: Infinity,
  }).subscribe(() => {});
}

it.each([
  ["TASK_UPDATED", "TASK_RELATION_UPDATED"],
  ["TASK_RELATION_UPDATED", "TASK_UPDATED"],
])(
  "handles interleaved pairs once when the second edit starts with %s",
  async (firstType, secondType) => {
    vi.useFakeTimers();
    const board = client.getQueryData<ProjectWithTasks>(boardKey)!;
    const [a] = board.columns[0].tasks;
    const b = { ...a, id: "b" };
    client.setQueryData(boardKey, {
      ...board,
      columns: [{ ...board.columns[0], tasks: [a, b] }, board.columns[1]],
    });
    const load = vi.fn(async () => board);
    const detail = ["task", "a"];
    const linked = ["task-relations", "parent"];
    const edge = { sourceTaskId: "parent", targetTaskId: "a" };
    const moved = { ...a, status: "doing" };
    const loadTask = vi.fn(async () => moved);
    const loadLinks = vi.fn(async () => [{ ...edge, targetTask: moved }]);
    client.setQueryData(detail, a);
    client.setQueryData(linked, [{ ...edge, targetTask: a }]);
    const stop = [
      observe(boardKey, load),
      observe(detail, loadTask),
      observe(linked, loadLinks),
    ];
    const finishA = deferTask();
    const finishB = deferTask();
    connect();
    const second = { taskId: "b", statusChangeId: "edit-2" };
    Socket.current.message("TASK_UPDATED", statusChange);
    Socket.current.message(firstType, second);
    Socket.current.message("TASK_RELATION_UPDATED", statusChange);
    Socket.current.message(secondType, second);
    await vi.advanceTimersByTimeAsync(200);
    finishB({ ...b, status: "doing" });
    await vi.advanceTimersByTimeAsync(0);
    finishA(moved);
    await vi.advanceTimersByTimeAsync(0);
    expect(load).not.toHaveBeenCalled();
    expect(loadTask).toHaveBeenCalledOnce();
    expect(loadLinks).toHaveBeenCalledOnce();
    expect(getTask).toHaveBeenCalledTimes(2);
    // Both positions are zero. The server orders ties by task ID.
    expect(client.getQueryData(boardKey)).toMatchObject({
      columns: [{ tasks: [] }, { tasks: [{ id: "a" }, { id: "b" }] }],
    });
    for (const unsubscribe of stop) unsubscribe();
  },
);

it.each([
  ["a second edit", true, "none"],
  ["a disconnect and a missed edit", false, "socket"],
  ["a Redis recovery during a task read", false, "redis"],
  ["a Redis recovery during a burst", true, "redis"],
] as const)(
  "keeps the board, open task and linked details current after %s",
  async (_, secondEdit, recovery) => {
    vi.useFakeTimers();
    const board = client.getQueryData<ProjectWithTasks>(boardKey)!;
    const [original] = board.columns[0].tasks;
    const first = { ...original, status: "doing" };
    const latest = { ...original, status: "archived" };
    let current = first;
    const refreshed = {
      ...board,
      columns: [{ ...board.columns[0], tasks: [] }, board.columns[1]],
      archivedTasks: [latest],
    };
    const detail = ["task", "a"];
    const linked = ["task-relations", "parent"];
    const links = (targetTask: typeof original) => [
      { sourceTaskId: "parent", targetTaskId: "a", targetTask },
    ];
    let release!: () => void;
    const pending = new Promise<void>((resolve) => {
      release = resolve;
    });
    const load = vi.fn(async () => refreshed);
    const loadTask = vi
      .fn(async () => current)
      .mockReturnValueOnce(pending.then(() => original));
    const loadLinks = vi
      .fn(async () => links(current))
      .mockReturnValueOnce(pending.then(() => links(original)));
    const stop = [
      observe(boardKey, load),
      observe(detail, loadTask),
      observe(linked, loadLinks),
    ];
    const finish = deferTask();
    connect();
    Socket.current.message("TASK_UPDATED", statusChange);
    current = latest;
    if (secondEdit) {
      const second = { taskId: "a", statusChangeId: "edit-2" };
      Socket.current.message("TASK_RELATION_UPDATED", second);
      Socket.current.message("TASK_UPDATED", second);
    }
    if (recovery === "redis")
      Socket.current.message("PROJECT_UPDATED", { resync: true });
    if (recovery === "socket") {
      Socket.current.onclose?.();
      await vi.advanceTimersByTimeAsync(1000);
      Socket.current.onopen?.();
    }
    await vi.advanceTimersByTimeAsync(200);
    release();
    finish(first);
    await vi.advanceTimersByTimeAsync(0);
    expect(load).toHaveBeenCalledOnce();
    expect(client.getQueryData(boardKey)).toEqual(refreshed);
    expect(client.getQueryData(linked)).toEqual(links(latest));
    expect(client.getQueryData(detail)).toEqual(latest);
    for (const unsubscribe of stop) unsubscribe();
  },
);

it.each([
  ["reconnect", false],
  ["reconnect during first load", true],
  ["Redis recovery during first load", true],
  ["fallback polling", false],
] as const)(
  "recovers a missed edit in the affected project only on %s",
  async (mode, firstLoad) => {
    vi.useFakeTimers();
    const task = { id: "a", projectId: "p", status: "todo" };
    const changed = { ...task, status: "doing" };
    const detail = ["task", "a"];
    const linked = ["task-relations", "parent"];
    const other = ["task", "b"];
    const peer = ["task-relations", "other"];
    const unrelated = { id: "b", projectId: "other", status: "todo" };
    const loadTask = vi.fn().mockResolvedValue(changed);
    const loadLinks = vi.fn().mockResolvedValue([{ targetTask: changed }]);
    let release: (() => void) | undefined;
    if (firstLoad) {
      const pending = new Promise<void>((resolve) => {
        release = resolve;
      });
      loadTask.mockReturnValueOnce(pending.then(() => task));
      loadLinks.mockReturnValueOnce(pending.then(() => [{ targetTask: task }]));
    } else {
      client.setQueryData(detail, task);
      client.setQueryData(linked, [{ targetTask: task }]);
    }
    client.setQueryData(other, unrelated);
    client.setQueryData(peer, [{ sourceTask: unrelated }]);
    const untouched = vi.fn(async () => []);
    const stop = [
      observe(detail, loadTask),
      observe(linked, loadLinks),
      observe(other, untouched),
      observe(peer, untouched),
    ];
    connect();
    if (mode === "Redis recovery during first load") {
      Socket.current.message("PROJECT_UPDATED", { resync: true });
    } else {
      for (const delay of [1000, 2000, 4000, 8000, 16000]) {
        Socket.current.onclose?.();
        await vi.advanceTimersByTimeAsync(delay);
        if (mode !== "fallback polling") break;
      }
      if (mode !== "fallback polling") Socket.current.onopen?.();
      else {
        Socket.current.onclose?.();
        await vi.advanceTimersByTimeAsync(30000);
      }
    }
    release?.();
    await vi.advanceTimersByTimeAsync(0);
    expect(client.getQueryData(detail)).toEqual(changed);
    expect(client.getQueryData(linked)).toEqual([{ targetTask: changed }]);
    expect(untouched).not.toHaveBeenCalled();
    for (const unsubscribe of stop) unsubscribe();
  },
);

it("lets slow task and relation reads finish between fallback polls", async () => {
  vi.useFakeTimers();
  const task = { id: "a", projectId: "p", status: "todo" };
  const detail = ["task", "a"];
  const linked = ["task-relations", "parent"];
  client.setQueryData(detail, task);
  client.setQueryData(linked, [{ targetTask: task }]);
  const fresh = { ...task, status: "doing" };
  const slow = () => new Promise((resolve) => setTimeout(resolve, 35_000));
  const loadTask = vi.fn(() => slow().then(() => fresh));
  const loadLinks = vi.fn(() => slow().then(() => [{ targetTask: fresh }]));
  const stop = [observe(detail, loadTask), observe(linked, loadLinks)];
  connect();
  for (const delay of [1000, 2000, 4000, 8000, 16000]) {
    Socket.current.onclose?.();
    await vi.advanceTimersByTimeAsync(delay);
  }
  Socket.current.onclose?.();
  await vi.advanceTimersByTimeAsync(30_000 + 119_000);
  expect(client.getQueryData(detail)).toEqual(fresh);
  expect(client.getQueryData(linked)).toEqual([{ targetTask: fresh }]);
  expect(loadTask).toHaveBeenCalledTimes(2);
  expect(loadLinks).toHaveBeenCalledTimes(2);
  expect(client.isFetching()).toBe(0);
  for (const unsubscribe of stop) unsubscribe();
});

it("recovers a quiet board once when Redis reconnects under an open socket", async () => {
  vi.useFakeTimers();
  const board = client.getQueryData<ProjectWithTasks>(boardKey)!;
  const [todo, doing] = board.columns;
  const task = { ...todo.tasks[0], status: "doing" };
  const refreshed = {
    ...board,
    columns: [
      { ...todo, tasks: [] },
      { ...doing, tasks: [task] },
    ],
  };
  const fields = ["custom-field-values", "p"];
  const detail = ["task", "a"];
  client.setQueryData(detail, todo.tasks[0]);
  client.setQueryData(fields, []);
  client.setQueryData(hierarchy, []);
  const load = vi.fn(async () => refreshed);
  const loadTask = vi.fn(async () => task);
  const loadFields = vi.fn(async () => []);
  const loadHierarchy = vi.fn(async () => []);
  const stop = [
    observe(boardKey, load),
    observe(detail, loadTask),
    observe(fields, loadFields),
    observe(hierarchy, loadHierarchy),
  ];
  connect();
  const socket = Socket.current;
  socket.message("PROJECT_UPDATED", { resync: true, projectId: "other" });
  await vi.advanceTimersByTimeAsync(0);
  expect(load).not.toHaveBeenCalled();
  socket.message("PROJECT_UPDATED", { resync: true });
  await vi.advanceTimersByTimeAsync(60_000);
  expect(Socket.current).toBe(socket);
  expect(client.getQueryData(boardKey)).toEqual(refreshed);
  expect(client.getQueryData(detail)).toEqual(task);
  for (const read of [load, loadTask, loadFields, loadHierarchy])
    expect(read).toHaveBeenCalledOnce();
  for (const unsubscribe of stop) unsubscribe();
});

it.each([
  ["marked", statusChange],
  ["legacy", { taskId: "a" }],
] as const)(
  "retains a full invalidation when an unmounted board has a %s task update in flight",
  async (_, update) => {
    const load = vi.fn(async () => ({
      ...client.getQueryData<ProjectWithTasks>(boardKey),
      name: "Latest",
    }));
    const stop = observe(boardKey, load);
    const finish = deferTask();
    connect();
    Socket.current.message("TASK_UPDATED", update);
    stop();
    await client.invalidateQueries({ queryKey: boardKey });
    await act(async () => finish({ id: "a", projectId: "p", status: "doing" }));
    expect(client.getQueryState(boardKey)?.isInvalidated).toBe(true);
    const unmount = observe(boardKey, load);
    await client.getQueryCache().find({ queryKey: boardKey })?.promise;
    expect(load).toHaveBeenCalledOnce();
    expect(client.getQueryData(boardKey)).toMatchObject({ name: "Latest" });
    unmount();
  },
);

it.each([
  ["both messages", ["TASK_UPDATED", "TASK_RELATION_UPDATED"]],
  ["the reversed pair", ["TASK_RELATION_UPDATED", "TASK_UPDATED"]],
  ["only the task", ["TASK_UPDATED"]],
  ["only the relation", ["TASK_RELATION_UPDATED"]],
] as const)(
  "patches a status and parent progress once with %s",
  async (_, types) => {
    const board = client.getQueryData<ProjectWithTasks>(boardKey)!;
    const parent = {
      ...board.columns[0].tasks[0],
      id: "parent",
      status: "doing",
      subtaskCounts: { completed: 0, total: 1 },
    };
    client.setQueryData(boardKey, {
      ...board,
      columns: [board.columns[0], { ...board.columns[1], tasks: [parent] }],
    });
    const load = vi.fn(async () => board);
    const stop = observe(boardKey, load);
    const linked = ["task-relations", parent.id];
    const edge = { sourceTaskId: parent.id, targetTaskId: "a" };
    client.setQueryData(hierarchy, [edge]);
    client.setQueryData(linked, [{ ...edge, targetTask: { status: "todo" } }]);
    const loadLinks = vi.fn(async () => [
      { ...edge, targetTask: { status: "doing" } },
    ]);
    const stopLinks = observe(linked, loadLinks);
    getTask.mockResolvedValue({
      ...board.columns[0].tasks[0],
      status: "doing",
      parentSubtaskCounts: [{ taskId: parent.id, completed: 1, total: 1 }],
    });
    connect();
    await act(async () => {
      for (const type of types)
        Socket.current.message(
          type,
          type === "TASK_UPDATED" ? statusChange : statusRelation,
        );
    });
    expect(getTask).toHaveBeenCalledExactlyOnceWith("a", "board");
    expect(load).not.toHaveBeenCalled();
    expect(client.getQueryData(boardKey)).toMatchObject({
      columns: [
        { tasks: [] },
        {
          tasks: [
            { id: "a", status: "doing" },
            { id: "parent", subtaskCounts: { completed: 1, total: 1 } },
          ],
        },
      ],
    });
    expect(client.getQueryData(linked)).toMatchObject([
      { targetTask: { status: "doing" } },
    ]);
    expect(loadLinks).toHaveBeenCalledOnce();
    expect(client.getQueryState(hierarchy)?.isInvalidated).toBe(false);
    stopLinks();
    stop();
  },
);

it.each([{ statusChangeId: "edit" }, { statusTaskId: "a" }])(
  "keeps a full refresh for an incomplete relation hint %o",
  (hint) => {
    connect();
    Socket.current.message("TASK_RELATION_UPDATED", { taskId: "", ...hint });
    expect(getTask).not.toHaveBeenCalled();
    expect(client.getQueryState(boardKey)?.isInvalidated).toBe(true);
  },
);

it("reconciles once after a status change during pagination", async () => {
  const { load, finish, stop } = startBoardLoad();
  connect();
  const board = client.getQueryData<ProjectWithTasks>(boardKey)!;
  const moved = { ...board.columns[0].tasks[0], status: "doing" };
  const fresh = {
    ...board,
    columns: [
      { ...board.columns[0], tasks: [] },
      { ...board.columns[1], tasks: [moved] },
    ],
  };
  load.mockResolvedValueOnce(fresh);
  Socket.current.message("TASK_UPDATED", statusChange);
  Socket.current.message("TASK_RELATION_UPDATED", statusRelation);
  expect(load).toHaveBeenCalledOnce();
  await act(async () => finish());
  expect(load).toHaveBeenCalledTimes(2);
  expect(getTask).not.toHaveBeenCalled();
  expect(client.getQueryData(boardKey)).toEqual(fresh);
  stop();
});

it.each(["before", "after"])(
  "keeps a legacy refresh queued %s a marked status during pagination",
  async (order) => {
    const peer = ["task-relations", "unrelated"];
    client.setQueryData(peer, []);
    const { load, finish, stop } = startBoardLoad();
    connect();
    const legacy = () =>
      Socket.current.message("TASK_RELATION_UPDATED", { taskId: "" });
    if (order === "before") legacy();
    Socket.current.message("TASK_RELATION_UPDATED", statusRelation);
    if (order === "after") legacy();
    expect(load).toHaveBeenCalledOnce();
    await act(async () => finish());
    expect(client.getQueryState(peer)?.isInvalidated).toBe(true);
    expect(load.mock.calls.length).toBeGreaterThan(1);
    expect(getTask).not.toHaveBeenCalled();
    stop();
  },
);

it("keeps newer sibling progress and a pending refresh when the older child has another parent", async () => {
  const board = client.getQueryData<ProjectWithTasks>(boardKey)!;
  const [a] = board.columns[0].tasks;
  const b = { ...a, id: "b" };
  const parents = ["shared", "other"].map((id) => ({ ...a, id }));
  client.setQueryData(boardKey, {
    ...board,
    columns: [
      { ...board.columns[0], tasks: [a, b, ...parents] },
      board.columns[1],
    ],
  });
  const finish = deferTask();
  getTask.mockResolvedValueOnce({
    ...b,
    status: "doing",
    parentSubtaskCounts: [{ taskId: "shared", completed: 2, total: 2 }],
  });
  connect();
  Socket.current.message("TASK_UPDATED", statusChange);
  await act(async () =>
    Socket.current.message("TASK_RELATION_UPDATED", {
      taskId: "b",
      statusChangeId: "edit-2",
    }),
  );
  await act(async () =>
    finish({
      ...a,
      status: "doing",
      parentSubtaskCounts: [
        { taskId: "shared", completed: 1, total: 2 },
        { taskId: "other", completed: 1, total: 1 },
      ],
    }),
  );
  expect(client.getQueryData(boardKey)).toMatchObject({
    columns: [
      {
        tasks: [
          { id: "shared", subtaskCounts: { completed: 2, total: 2 } },
          { id: "other", subtaskCounts: { completed: 1, total: 1 } },
        ],
      },
      { tasks: [{ id: "a" }, { id: "b" }] },
    ],
  });
  expect(client.getQueryState(boardKey)?.isInvalidated).toBe(true);
});

it("keeps an inactive board stale after a full refresh and a status edit", async () => {
  connect();
  Socket.current.message("TASK_RELATION_UPDATED", {});
  await act(async () => Socket.current.message("TASK_UPDATED", statusChange));
  expect(getTask).not.toHaveBeenCalled();
  expect(client.getQueryState(boardKey)?.isInvalidated).toBe(true);
});

it("ignores a status change for a different project", () => {
  connect();
  for (const type of ["TASK_UPDATED", "TASK_RELATION_UPDATED"])
    Socket.current.message(type, { ...statusChange, projectId: "other" });
  expect(getTask).not.toHaveBeenCalled();
  expect(client.getQueryState(boardKey)?.isInvalidated).toBe(false);
});

it.each([
  ["the status read fails", null],
  ["the task changed projects", { id: "a", projectId: "other" }],
  [
    "a subtask lacks parent progress",
    { id: "a", projectId: "p", status: "doing", isSubtask: true },
  ],
] as const)("falls back to the full board if %s", async (_, task) => {
  if (task) getTask.mockResolvedValue(task);
  else getTask.mockRejectedValue(new Error("Forbidden"));
  const before = client.getQueryData(boardKey);
  connect();
  await act(async () => {
    Socket.current.message("TASK_UPDATED", statusChange);
    Socket.current.message("TASK_RELATION_UPDATED", statusChange);
  });
  expect(client.getQueryState(boardKey)?.isInvalidated).toBe(true);
  expect(client.getQueryData(boardKey)).toBe(before);
});

it("reconciles parent progress if a reorder supersedes a status read", async () => {
  vi.useFakeTimers();
  const finish = deferTask();
  connect();
  Socket.current.message("TASK_UPDATED", statusChange);
  Socket.current.message("TASKS_REORDERED", {
    tasks: [{ id: "a", position: 4, status: "doing" }],
  });
  finish({ id: "a", projectId: "p", status: "doing", position: 0 });
  await vi.advanceTimersByTimeAsync(200);
  expect(client.getQueryData(boardKey)).toMatchObject({
    columns: [{ tasks: [] }, { tasks: [{ id: "a", position: 4 }] }],
  });
  expect(client.getQueryState(boardKey)?.isInvalidated).toBe(true);
});

it("refreshes only child indicators without reloading the board", async () => {
  client.setQueryData(boardKey, {
    id: "p",
    columns: [
      {
        id: "todo",
        slug: "todo",
        tasks: Array.from({ length: 6 }, (_, index) => ({
          id: `child-${index}`,
          title: `Child ${index}`,
          subtaskParents: [{ id: "parent", title: "Old", projectId: "p" }],
        })),
      },
    ],
    plannedTasks: [],
    archivedTasks: [],
  });
  getTask.mockResolvedValue({
    subtaskParents: [{ id: "parent", title: "New", projectId: "p" }],
    title: "Must not overwrite other task fields",
  });
  connect();
  await act(async () => {
    for (let index = 0; index < 6; index++) {
      Socket.current.message("TASK_UPDATED", {
        taskId: `child-${index}`,
        parentIndicatorOnly: true,
      });
    }
  });
  expect(client.getQueryData(boardKey)).toMatchObject({
    columns: [
      {
        tasks: Array.from({ length: 6 }, (_, index) => ({
          title: `Child ${index}`,
          subtaskParents: [{ title: "New" }],
        })),
      },
    ],
  });
  expect(getTask).toHaveBeenCalledTimes(6);
  expect(client.getQueryState(boardKey)?.isInvalidated).toBe(false);
});

it("discards parent metadata from an old response after the board changes", async () => {
  const finish = deferTask();
  connect();
  Socket.current.message("TASK_UPDATED", {
    taskId: "a",
    parentIndicatorOnly: true,
  });
  expect(getTask).toHaveBeenCalledExactlyOnceWith("a", "board");
  Socket.current.message("PROJECT_UPDATED", {});
  await act(async () =>
    finish({ subtaskParents: [{ id: "secret", title: "Private" }] }),
  );
  expect(client.getQueryState(boardKey)?.isInvalidated).toBe(true);
  const task =
    client.getQueryData<ProjectWithTasks>(boardKey)?.columns[0].tasks[0];
  expect(task?.id).toBe("a");
  expect(task?.subtaskParents).toBeUndefined();
});

it("clears a completed task's repeat rule and refreshes for its successor", async () => {
  client.setQueryData(hierarchy, []);
  const recurrence = { frequency: "weekly", interval: 1, timeZone: "UTC" };
  client.setQueryData(boardKey, {
    id: "p",
    columns: [
      { id: "todo", slug: "todo", tasks: [] },
      {
        id: "done",
        slug: "done",
        tasks: [{ id: "a", projectId: "p", status: "done", recurrence }],
      },
    ],
    plannedTasks: [],
    archivedTasks: [],
  });
  getTask.mockResolvedValue({
    id: "a",
    projectId: "p",
    status: "done",
    recurrence: null,
  });
  connect();
  await act(async () =>
    Socket.current.message("TASK_UPDATED", { taskId: "a" }),
  );
  expect(client.getQueryData(boardKey)).toMatchObject({
    columns: [{ tasks: [] }, { tasks: [{ id: "a", recurrence: null }] }],
  });
  getTask.mockResolvedValue({
    id: "next-occurrence",
    projectId: "p",
    status: "todo",
    recurrence,
    startDate: "2026-03-16T00:00:00.000Z",
    dueDate: "2026-03-17T00:00:00.000Z",
  });
  await act(async () =>
    Socket.current.message("TASK_CREATED", { taskId: "next-occurrence" }),
  );
  expect(client.getQueryData(boardKey)).toMatchObject({
    columns: [
      {
        tasks: [
          {
            id: "next-occurrence",
            recurrence,
            startDate: "2026-03-16T00:00:00.000Z",
            dueDate: "2026-03-17T00:00:00.000Z",
          },
        ],
      },
      { tasks: [{ id: "a", recurrence: null }] },
    ],
  });
  expect(client.getQueryState(hierarchy)?.isInvalidated).toBe(false);
});

it.each(["TASKS_REORDERED", "TASK_RELATION_UPDATED"])(
  "discards a task refresh started before %s",
  async (type) => {
    const finish = deferTask();
    connect();
    Socket.current.message("TASK_UPDATED", { taskId: "a" });
    expect(getTask).toHaveBeenCalledExactlyOnceWith("a", "board");
    Socket.current.message(type, {
      tasks: [{ id: "a", position: 2, status: "doing" }],
    });
    const afterEvent = client.getQueryData(boardKey);
    await act(async () =>
      finish({ id: "a", projectId: "p", status: "todo", title: "Old" }),
    );
    expect(client.getQueryData(boardKey)).toBe(afterEvent);
    if (type === "TASKS_REORDERED")
      expect(
        client.getQueryData<ProjectWithTasks>(boardKey)?.columns[1].tasks[0].id,
      ).toBe("a");
  },
);

it("coalesces duplicate edits until pagination finishes without restarting it", async () => {
  const { load, finish, stop } = startBoardLoad();
  client.setQueryData(previewKey, sample);
  getTask.mockResolvedValue({
    title: "Edited",
    id: "a",
    projectId: "p",
    status: "doing",
    position: 2,
  });
  connect();
  Socket.current.message("TASK_UPDATED", { taskId: "a" });
  Socket.current.message("TASK_UPDATED", { taskId: "a" });
  expect(client.getQueryState(boardKey)?.isInvalidated).toBe(false);
  expect(getTask).not.toHaveBeenCalled();
  await act(async () => finish());
  expect(client.getQueryData(boardKey)).toMatchObject({
    columns: [{ tasks: [] }, { tasks: [{ id: "a", position: 2 }] }],
  });
  expect(client.getQueryData(previewKey)).toMatchObject({
    matchingTasks: [{ title: "Edited" }],
  });
  expect(client.getQueryState(previewKey)?.isInvalidated).toBe(false);
  expect(getTask).toHaveBeenCalledExactlyOnceWith("a", "board");
  expect(load).toHaveBeenCalledOnce();
  stop();
});

it.each(["handshake", "Redis recovery"])(
  "reconciles the board and hierarchy once after %s during pagination",
  async (mode) => {
    client.setQueryData(hierarchy, []);
    const { load, finish, stop } = startBoardLoad();
    connect();
    if (mode === "handshake") Socket.current.onopen?.();
    else Socket.current.message("PROJECT_UPDATED", { resync: true });
    await Promise.resolve();
    expect(load).toHaveBeenCalledOnce();
    expect(client.getQueryState(hierarchy)?.isInvalidated).toBe(false);
    await act(async () => finish());
    expect(load).toHaveBeenCalledTimes(2);
    expect(client.getQueryState(hierarchy)?.isInvalidated).toBe(true);
    stop();
  },
);

it("preserves separate effects across pagination and a disconnect before replay", async () => {
  vi.useFakeTimers();
  const comments = ["comments", "a"];
  const labels = ["labels", "a"];
  client.setQueryData(comments, []);
  client.setQueryData(labels, []);
  const { finish, stop } = startBoardLoad();
  getTask.mockResolvedValue({ id: "a", projectId: "p", status: "todo" });
  connect();
  Socket.current.message("COMMENT_UPDATED", { taskId: "a" });
  Socket.current.message("TASK_LABEL_UPDATED", { taskId: "a" });
  finish();
  Socket.current.onclose?.();
  await vi.advanceTimersByTimeAsync(1000);
  expect(client.getQueryState(comments)?.isInvalidated).toBe(false);
  Socket.current.onopen?.();
  await vi.advanceTimersByTimeAsync(0);
  expect(client.getQueryState(comments)?.isInvalidated).toBe(true);
  expect(client.getQueryState(labels)?.isInvalidated).toBe(true);
  stop();
});

it.each(["parent", "sibling"])(
  "preserves newer parent progress when an older %s response arrives last",
  async (source) => {
    const id = source === "parent" ? "a" : "old-child";
    const finish = deferTask();
    getTask.mockResolvedValueOnce({
      id: "b",
      projectId: "p",
      status: "todo",
      parentSubtaskCounts: [{ taskId: "a", completed: 2, total: 2 }],
    });
    const read = () =>
      client
        .getQueryData<ProjectWithTasks>(boardKey)
        ?.columns[0].tasks.find((task) => task.id === "a")?.subtaskCounts;
    connect();
    Socket.current.message("TASK_UPDATED", { taskId: id });
    await act(async () =>
      Socket.current.message("TASK_UPDATED", { taskId: "b" }),
    );
    expect(read()).toEqual({ completed: 2, total: 2 });
    const old = { completed: 1, total: 2 };
    await act(async () =>
      finish({
        id,
        projectId: "p",
        status: "todo",
        ...(source === "parent"
          ? { subtaskCounts: old }
          : { parentSubtaskCounts: [{ taskId: "a", ...old }] }),
      }),
    );
    expect(client.getQueryState(boardKey)?.isInvalidated).toBe(true);
    expect(read()).toEqual({ completed: 2, total: 2 });
  },
);

it("bounds per-task reads during a thousand-event burst and reconciles once", async () => {
  vi.useFakeTimers();
  const load = vi.fn(async () => client.getQueryData(boardKey));
  const observer = new QueryObserver(client, {
    queryKey: boardKey,
    queryFn: load,
    staleTime: Infinity,
  });
  const stop = observer.subscribe(() => {});
  getTask.mockImplementation(() => new Promise(() => {}));
  connect();
  for (let i = 0; i < 1000; i++)
    Socket.current.message("TASK_UPDATED", { taskId: `task-${i}` });
  expect(getTask).toHaveBeenCalledTimes(4);
  await vi.advanceTimersByTimeAsync(200);
  expect(load).toHaveBeenCalledOnce();
  expect(getTask).toHaveBeenCalledTimes(4);
  stop();
});

it("keeps a label refresh in its original column without clearing sync invalidations", async () => {
  const task = { id: "a", projectId: "p", status: "todo" };
  client.setQueryData(boardKey, {
    id: "p",
    columns: [
      { id: "todo", slug: "todo", columnId: "first", tasks: [] },
      { id: "todo", slug: "todo", columnId: "second", tasks: [task] },
    ],
    plannedTasks: [],
    archivedTasks: [],
  });
  const rulesKey = ["integration-sync", "p", "github", ""];
  client.setQueryData(rulesKey, sample);
  client.setQueryData(previewKey, { matchingTasks: [], pausedTasks: [] });
  getTask.mockResolvedValueOnce({
    ...task,
    title: "Current",
    columnId: "second",
  });
  connect();
  await act(async () =>
    Socket.current.message("TASK_LABEL_UPDATED", { taskId: "a" }),
  );
  expect(client.getQueryData(boardKey)).toMatchObject({
    columns: [{ tasks: [] }, { tasks: [{ id: "a", labels: [] }] }],
  });
  expect(client.getQueryState(boardKey)?.isInvalidated).toBe(false);
  expect(client.getQueryState(rulesKey)?.isInvalidated).toBe(true);
  expect(client.getQueryState(previewKey)?.isInvalidated).toBe(true);
});

it.each([null, "todo-id"])(
  "refetches an ambiguous task move with column ID %s",
  async (columnId) => {
    const board = client.getQueryData<ProjectWithTasks>(boardKey)!;
    const before = {
      ...board,
      columns: [
        { ...board.columns[0], columnId: "todo-id" },
        { ...board.columns[1], columnId: "first" },
        { ...board.columns[1], columnId: "second" },
      ],
    };
    client.setQueryData(boardKey, structuredClone(before));
    getTask.mockResolvedValueOnce({
      id: "a",
      projectId: "p",
      status: "doing",
      columnId,
    });
    connect();
    await act(async () =>
      Socket.current.message("TASK_MOVED", { taskId: "a" }),
    );
    expect(client.getQueryState(boardKey)?.isInvalidated).toBe(true);
    expect(client.getQueryData(boardKey)).toEqual(before);
  },
);

it.each(["doing", "planned"])(
  "refetches an ambiguous reorder into %s without guessing a destination",
  (status) => {
    const board = client.getQueryData<ProjectWithTasks>(boardKey)!;
    const before = {
      ...board,
      columns: [...board.columns, { id: status, slug: status, tasks: [] }],
    };
    client.setQueryData(boardKey, structuredClone(before));
    connect();
    Socket.current.message("TASKS_REORDERED", {
      tasks: [{ id: "a", position: 0, status }],
    });
    expect(client.getQueryState(boardKey)?.isInvalidated).toBe(true);
    expect(client.getQueryData(boardKey)).toEqual(before);
  },
);

it("reorders a planned list when the server omits unchanged statuses", () => {
  client.setQueryData(boardKey, {
    ...client.getQueryData<ProjectWithTasks>(boardKey),
    plannedTasks: [
      { id: "p1", projectId: "p", status: "planned", position: 0 },
      { id: "p2", projectId: "p", status: "planned", position: 1 },
    ],
  });
  connect();
  Socket.current.message("TASKS_REORDERED", {
    tasks: [
      { id: "p1", position: 1 },
      { id: "p2", position: 0 },
    ],
  });
  expect(client.getQueryData(boardKey)).toMatchObject({
    plannedTasks: [{ id: "p2" }, { id: "p1" }],
  });
});

it("moves tasks between planned, active and archived lists before HTTP", () => {
  client.setQueryData(boardKey, {
    ...client.getQueryData<ProjectWithTasks>(boardKey),
    plannedTasks: [
      { id: "p1", projectId: "p", status: "planned", position: 0 },
    ],
  });
  connect();
  Socket.current.message("TASKS_REORDERED", {
    tasks: [
      { id: "p1", position: 1, status: "todo" },
      { id: "a", position: 0, status: "archived" },
    ],
  });
  expect(client.getQueryData(boardKey)).toMatchObject({
    plannedTasks: [],
    columns: [{ tasks: [{ id: "p1", status: "todo" }] }, { tasks: [] }],
    archivedTasks: [{ id: "a", status: "archived", columnId: null }],
  });
  expect(client.getQueryState(boardKey)?.isInvalidated).toBe(false);
});

it("reconciles a remote read superseded by a local task edit", async () => {
  const finish = deferTask();
  connect();
  Socket.current.message("TASK_UPDATED", { taskId: "a" });
  expect(getTask).toHaveBeenCalledExactlyOnceWith("a", "board");
  markBoardCacheChanged(client, "p", "a");
  const before = client.getQueryData(boardKey);
  await act(async () =>
    finish({ id: "a", projectId: "p", status: "todo", dueDate: "2026-10-01" }),
  );
  expect(client.getQueryState(boardKey)?.isInvalidated).toBe(true);
  expect(client.getQueryData(boardKey)).toBe(before);
});

it.each(["TASK_MOVED", "TASKS_REORDERED"])(
  "refreshes details now and page boundaries once after %s during pagination",
  async (type) => {
    const affected = [
      ["task", "a"],
      ["task", "b"],
    ];
    if (type === "TASK_MOVED")
      affected.push(
        ["external-links", "a"],
        ["custom-field-values", "a"],
        ["custom-field-values", "p"],
        ["custom-field-filter-values", "p"],
        ["integration-sync", "p"],
        ["integration-sync-preview", "p"],
        hierarchy,
      );
    for (const key of affected) client.setQueryData(key, []);
    const { load, finish, stop } = startBoardLoad();
    connect();
    for (const id of ["a", "b"])
      Socket.current.message(
        type,
        type === "TASK_MOVED"
          ? { taskId: id }
          : { tasks: [{ id, position: 0 }] },
      );
    for (const key of affected)
      expect(client.getQueryState(key)?.isInvalidated).toBe(true);
    expect(client.getQueryState(boardKey)?.isInvalidated).toBe(false);
    expect(load).toHaveBeenCalledOnce();
    await act(async () => finish());
    expect(load).toHaveBeenCalledTimes(2);
    expect(getTask).not.toHaveBeenCalled();
    stop();
  },
);

it("keeps a detail-only view current without reading an unsampled title", () => {
  client.removeQueries({ queryKey: boardKey });
  client.setQueryData(["task", "a"], { id: "a" });
  client.setQueryData(["external-links", "a"], []);
  connect();
  Socket.current.message("TASK_UPDATED", {
    taskId: "a",
    taskTitleChanged: true,
  });
  expect(getTask).not.toHaveBeenCalled();
  expect(client.getQueryState(["task", "a"])?.isInvalidated).toBe(true);
  expect(client.getQueryState(["external-links", "a"])?.isInvalidated).toBe(
    true,
  );
});

it("refreshes the whole board when an update has no task ID", () => {
  connect();
  Socket.current.onmessage?.({ data: "{bad" });
  expect(client.getQueryState(boardKey)?.isInvalidated).toBe(false);
  Socket.current.message("TASK_UPDATED", { taskId: "" });
  expect(client.getQueryState(boardKey)?.isInvalidated).toBe(true);
});

it("drains queued detail events after retries fall back to polling", async () => {
  vi.useFakeTimers();
  const affected = [
    ["comments", "a"],
    ["activities", "a"],
    ["labels", "a"],
    ["task", "a"],
    ["external-links", "a"],
  ];
  for (const key of affected) client.setQueryData(key, []);
  const relations = ["task-relations", "b"];
  client.setQueryDefaults(relations, { queryFn: async () => [] });
  client.setQueryData(relations, [{ sourceTaskId: "a", targetTaskId: "b" }]);
  const { finish, stop } = startBoardLoad();
  connect();
  Socket.current.message("COMMENT_UPDATED", { taskId: "a" });
  Socket.current.message("TASK_LABEL_UPDATED", { taskId: "a" });
  Socket.current.message("TASK_UPDATED", { taskId: "a" });
  Socket.current.message("TASK_RELATION_UPDATED", {
    sourceTaskId: "a",
    targetTaskId: "b",
  });
  for (const delay of [1000, 2000, 4000, 8000, 16000]) {
    Socket.current.onclose?.();
    await vi.advanceTimersByTimeAsync(delay);
  }
  Socket.current.onclose?.();
  finish();
  await vi.advanceTimersByTimeAsync(0);
  for (const key of affected)
    expect(client.getQueryState(key)?.isInvalidated).toBe(true);
  expect(client.getQueryData(relations)).toEqual([]);
  expect(getTask).not.toHaveBeenCalled();
  stop();
});

it("refreshes project metadata and sync scope but only changed links", () => {
  const affected = [
    ["labels", "workspace"],
    ["columns", "p"],
    ["integration-sync", "p", "github"],
    ["integration-sync-preview", "p", "github"],
  ];
  const links = ["external-links", "a"];
  const review = ["integration-sync-review", "p", "github", "link"];
  for (const key of [...affected, links, review]) client.setQueryData(key, []);
  connect();
  Socket.current.message("PROJECT_UPDATED", {});
  for (const key of affected)
    expect(client.getQueryState(key)?.isInvalidated).toBe(true);
  expect(client.getQueryState(links)?.isInvalidated).toBe(false);
  expect(client.getQueryState(review)?.isInvalidated).toBe(false);
  Socket.current.message("PROJECT_UPDATED", { linksChanged: true });
  expect(client.getQueryState(links)?.isInvalidated).toBe(true);
});

it.each([true, false])(
  "refreshes the saved title with one authorized read (board loaded = %s)",
  async (loaded) => {
    if (!loaded) client.removeQueries({ queryKey: boardKey });
    client.setQueryData(previewKey, sample);
    getTask.mockResolvedValue({
      id: "a",
      title: "Current",
      projectId: "p",
      status: "todo",
    });
    connect();
    await act(async () =>
      Socket.current.message("TASK_UPDATED", {
        taskId: "a",
        taskTitleChanged: true,
      }),
    );
    expect(getTask).toHaveBeenCalledExactlyOnceWith("a", "board");
    expect(client.getQueryData(previewKey)).toMatchObject({
      matchingTasks: [{ title: "Current" }],
    });
    expect(client.getQueryState(previewKey)?.isInvalidated).toBe(false);
    if (loaded)
      expect(client.getQueryData(boardKey)).toMatchObject({
        columns: [{ tasks: [{ title: "Current" }] }, { tasks: [] }],
      });
  },
);

it("keeps the preview title and marks the board stale when access is denied", async () => {
  client.setQueryData(previewKey, sample);
  getTask.mockRejectedValue(new Error("Forbidden"));
  connect();
  await act(async () =>
    Socket.current.message("TASK_UPDATED", {
      taskId: "a",
      taskTitleChanged: true,
    }),
  );
  expect(getTask).toHaveBeenCalledOnce();
  expect(client.getQueryState(boardKey)?.isInvalidated).toBe(true);
  expect(client.getQueryData(previewKey)).toMatchObject({
    matchingTasks: [{ title: "Old" }],
  });
});

it("refreshes both closed task lists and the hierarchy after unlinking", async () => {
  const edge = { sourceTaskId: "a", targetTaskId: "b" };
  client.setQueryData(hierarchy, [edge]);
  for (const id of ["a", "b"]) {
    const key = ["task-relations", id];
    client.setQueryDefaults(key, { queryFn: async () => [] });
    client.setQueryData(key, [edge]);
  }
  connect();
  await act(async () => Socket.current.message("TASK_RELATION_UPDATED", edge));
  expect(client.getQueryState(hierarchy)?.isInvalidated).toBe(true);
  for (const id of ["a", "b"])
    expect(client.getQueryData(["task-relations", id])).toEqual([]);
});

it("refreshes a cross-project child without exposing its parent ID", async () => {
  const child = ["task-relations", "a"];
  client.setQueryDefaults(child, { queryFn: async () => [] });
  client.setQueryData(child, [{ targetTaskId: "a" }]);
  client.setQueryData(hierarchy, []);
  connect();
  await act(async () =>
    Socket.current.message("TASK_RELATION_UPDATED", {
      taskId: "a",
      targetTaskId: "a",
    }),
  );
  expect(client.getQueryData(child)).toEqual([]);
  expect(client.getQueryState(hierarchy)?.isInvalidated).toBe(true);
});

it("reloads the board but not the edge list for an unmarked relation refresh", () => {
  const linked = ["task-relations", "a"];
  client.setQueryData(linked, []);
  client.setQueryData(hierarchy, []);
  connect();
  Socket.current.message("TASK_RELATION_UPDATED", {});
  expect(client.getQueryState(boardKey)?.isInvalidated).toBe(true);
  expect(client.getQueryState(linked)?.isInvalidated).toBe(true);
  expect(client.getQueryState(hierarchy)?.isInvalidated).toBe(false);
});

it("removes a deleted task immediately and refreshes the hierarchy", () => {
  client.setQueryData(hierarchy, []);
  connect();
  Socket.current.message("TASK_DELETED", { taskId: "a" });
  expect(client.getQueryState(hierarchy)?.isInvalidated).toBe(true);
  expect(client.getQueryData(boardKey)).toMatchObject({
    columns: [{ tasks: [] }, { tasks: [] }],
  });
});

it("refreshes closed parent relations when a linked task moves away", async () => {
  const parent = ["task-relations", "parent"];
  const edge = { sourceTaskId: "parent", targetTaskId: "a" };
  client.setQueryData(hierarchy, []);
  client.setQueryDefaults(parent, {
    queryFn: async () => [{ ...edge, projectId: "new" }],
  });
  client.setQueryData(parent, [{ ...edge, projectId: "p" }]);
  getTask.mockResolvedValue({ id: "a", projectId: "new" });
  connect();
  await act(async () => Socket.current.message("TASK_MOVED", { taskId: "a" }));
  expect(client.getQueryState(hierarchy)?.isInvalidated).toBe(true);
  expect(client.getQueryData(parent)).toEqual([{ ...edge, projectId: "new" }]);
  expect(client.getQueryData(boardKey)).toMatchObject({
    columns: [{ tasks: [] }, { tasks: [] }],
  });
});

it("still removes a task that moved away from an already invalidated board", async () => {
  await client.invalidateQueries({ queryKey: boardKey });
  getTask.mockResolvedValue({ id: "a", projectId: "other" });
  connect();
  await act(async () => Socket.current.message("TASK_MOVED", { taskId: "a" }));
  expect(client.getQueryData(boardKey)).toMatchObject({
    columns: [{ tasks: [] }, { tasks: [] }],
  });
  expect(client.getQueryState(boardKey)?.isInvalidated).toBe(true);
});
