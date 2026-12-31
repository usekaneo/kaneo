import { EventEmitter } from "node:events";
import type { WSContext } from "hono/ws";
import { workspaceUserTable } from "../../../apps/api/src/database/schema";
import {
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vite-plus/test";
import {
  addConnection,
  addUserConnection,
  removeUserConnection,
  broadcastToProject,
  closeProjectConnections,
  initializeWebSocketAdapter,
  removeConnection,
  revokeWorkspaceConnections,
  revokeUserConnections,
  shutdownWebSocketAdapter,
} from "../../../apps/api/src/ws";
import { subscribeToEvent } from "../../../apps/api/src/events";

const m = vi.hoisted(() => ({
  lookup: vi.fn(),
  members: vi.fn(),
  credentials: vi.fn(),
  admins: vi.fn(),
  projectAccess: vi.fn(),
  inaccessible: vi.fn(),
  sync: vi.fn(),
  redis: false,
  publish: vi.fn(),
  relationTaskProject: vi.fn(),
  children: vi.fn(),
}));
vi.mock("../../../apps/api/src/task/get-subtask-parent-projects", () => ({
  getRelationTaskProject: m.relationTaskProject,
  getSubtaskParentProjects: vi.fn(async () => []),
  getSubtaskChildren: m.children,
}));
vi.mock(
  "../../../apps/api/src/ws/workspace-access",
  async (importOriginal) => ({
    ...(await importOriginal<
      typeof import("../../../apps/api/src/ws/workspace-access")
    >()),
    syncWorkspaceAccess: m.sync,
  }),
);
vi.mock("../../../apps/api/src/database", () => ({
  default: {
    select: (fields: Record<string, unknown>) => ({
      from: () => ({
        where: () =>
          fields.role && fields.userId !== workspaceUserTable.userId
            ? m.admins()
            : fields.id
              ? m.credentials()
              : fields.userId
                ? m.members()
                : { limit: m.lookup },
      }),
    }),
  },
}));
vi.mock(
  "../../../apps/api/src/project-access/filter-users-with-project-access",
  () => ({
    filterUsersWithProjectAccess: async () =>
      new Set(
        ((await m.projectAccess()) as { userId: string }[]).map(
          (row) => row.userId,
        ),
      ),
  }),
);
vi.mock("../../../apps/api/src/events", () => ({ subscribeToEvent: vi.fn() }));
vi.mock(
  "../../../apps/api/src/project-access/find-inaccessible-project-ids",
  () => ({
    findInaccessibleProjectIds: m.inaccessible,
  }),
);
vi.mock(
  "../../../apps/api/src/project-access/list-workspace-project-ids",
  () => ({ listWorkspaceProjectIds: async () => [] }),
);
const projectAccessUpdated = vi
  .mocked(subscribeToEvent)
  .mock.calls.find(([eventName]) => eventName === "project_access.updated")![1];
const relationDeleted = vi
  .mocked(subscribeToEvent)
  .mock.calls.find(([eventName]) => eventName === "task-relation.deleted")![1];
const titleChanged = vi
  .mocked(subscribeToEvent)
  .mock.calls.find(([eventName]) => eventName === "task.title_changed")![1];
const subscriber = Object.assign(new EventEmitter(), {
  psubscribe: async () => {},
  punsubscribe: async () => {},
});
vi.mock("../../../apps/api/src/redis", () => ({
  isRedisConfigured: () => m.redis,
  getRedisPub: () => ({ publish: m.publish }),
  getRedisSub: () => subscriber,
  closeRedis: vi.fn(),
}));
const tracked: Array<[string, ReturnType<typeof addConnection>]> = [];
function connect(
  projectId = "project",
  workspaceId = "old",
  userId = "user",
  initiatorId = "window",
  sessionId: string | null = null,
) {
  const ws = { send: vi.fn(), close: vi.fn() };
  tracked.push([
    projectId,
    addConnection(
      projectId,
      ws as unknown as WSContext,
      userId,
      initiatorId,
      workspaceId,
      undefined,
      sessionId,
    ),
  ]);
  return ws;
}
const update = {
  type: "TASK_UPDATED",
  projectId: "project",
  taskId: "private-task",
} as const;
const resync = { type: "PROJECT_UPDATED", projectId: "project", resync: true };
const messages = (ws: ReturnType<typeof connect>) =>
  ws.send.mock.calls.map(([payload]) => JSON.parse(payload));

beforeEach(() => {
  m.redis = false;
  m.admins.mockResolvedValue([]);
  m.members.mockResolvedValue([{ userId: "user" }]);
  m.credentials.mockResolvedValue([]);
  m.projectAccess.mockResolvedValue([{ userId: "user" }]);
  m.inaccessible.mockResolvedValue([]);
  m.lookup.mockResolvedValue([{ workspaceId: "old" }]);
  m.publish.mockResolvedValue(1);
  m.relationTaskProject.mockImplementation(async (id: string) => [
    { projectId: id === "parent" ? "parent-project" : "child-project" },
  ]);
  m.children.mockResolvedValue([]);
});
afterEach(async () => {
  await shutdownWebSocketAdapter();
  for (const [id, conn] of tracked.splice(0)) removeConnection(id, conn);
  vi.clearAllMocks();
  vi.useRealTimers();
});
describe("cross-project relation deletion", () => {
  it("refreshes the child project without exposing the parent task", async () => {
    vi.useFakeTimers();
    await initializeWebSocketAdapter();
    const parent = connect("parent-project");
    const child = connect("child-project");
    await relationDeleted({
      projectId: "parent-project",
      taskId: "parent",
      sourceTaskId: "parent",
      targetTaskId: "child",
    });
    await vi.advanceTimersByTimeAsync(100);
    expect(parent.send).toHaveBeenCalledWith(
      JSON.stringify({
        type: "TASK_RELATION_UPDATED",
        projectId: "parent-project",
        taskId: "parent",
        sourceTaskId: "parent",
      }),
    );
    expect(child.send).toHaveBeenCalledWith(
      JSON.stringify({
        type: "TASK_RELATION_UPDATED",
        projectId: "child-project",
        taskId: "child",
        targetTaskId: "child",
      }),
    );
  });

  it("refreshes child boards when their parent is renamed without sending the title", async () => {
    vi.useFakeTimers();
    await initializeWebSocketAdapter();
    const child = connect("child-project");
    m.children.mockResolvedValue([{ id: "child", projectId: "child-project" }]);
    await titleChanged({
      projectId: "parent-project",
      taskId: "parent",
      title: "Private parent title",
    });
    await vi.advanceTimersByTimeAsync(100);
    expect(child.send).toHaveBeenCalledWith(
      JSON.stringify({
        type: "TASK_UPDATED",
        projectId: "child-project",
        taskId: "child",
        parentIndicatorOnly: true,
      }),
    );
  });
});
describe("project move revocation", () => {
  it("closes local connections and discards queued updates without touching another project", async () => {
    vi.useFakeTimers();
    await initializeWebSocketAdapter();
    const old = connect();
    const other = connect("other");
    broadcastToProject("project", update);
    await closeProjectConnections("project");
    await vi.advanceTimersByTimeAsync(100);
    expect(old.close).toHaveBeenCalledWith(1008, "Project workspace changed");
    expect(old.send.mock.calls.map(([data]) => JSON.parse(data).type)).toEqual([
      "PROJECT_MOVED",
    ]);
    expect(other.close).not.toHaveBeenCalled();
  });
  it("rejects stale workspace connections even when revocation was missed", async () => {
    vi.useFakeTimers();
    await initializeWebSocketAdapter();
    const old = connect();
    const current = connect("project", "new");
    m.lookup.mockResolvedValue([{ workspaceId: "new" }]);
    broadcastToProject("project", update);
    await vi.advanceTimersByTimeAsync(100);
    expect(old.send).not.toHaveBeenCalled();
    expect(old.close).toHaveBeenCalled();
    expect(current.send).toHaveBeenCalledWith(JSON.stringify(update));
  });
  it.each(["lookup", "members", "projectAccess"] as const)(
    "skips delivery without revoking access on transient %s failure",
    async (lookup) => {
      vi.useFakeTimers();
      await initializeWebSocketAdapter();
      const old = connect();
      m[lookup].mockRejectedValueOnce(new Error("Database unavailable"));
      broadcastToProject("project", update);
      await vi.advanceTimersByTimeAsync(100);
      expect(old.send).not.toHaveBeenCalled();
      expect(old.close).not.toHaveBeenCalled();
      broadcastToProject("project", update);
      await vi.advanceTimersByTimeAsync(100);
      expect(old.send).toHaveBeenCalledWith(JSON.stringify(update));
    },
  );
  it("does not send an in-flight update after local revocation", async () => {
    vi.useFakeTimers();
    await initializeWebSocketAdapter();
    const old = connect();
    const lookup = Promise.withResolvers<Array<{ workspaceId: string }>>();
    m.lookup.mockReturnValueOnce(lookup.promise);
    broadcastToProject("project", update);
    await vi.advanceTimersByTimeAsync(100);
    await closeProjectConnections("project");
    lookup.resolve([{ workspaceId: "old" }]);
    await vi.advanceTimersByTimeAsync(0);
    expect(old.send.mock.calls.map(([data]) => JSON.parse(data).type)).toEqual([
      "PROJECT_MOVED",
    ]);
  });
  it("revokes sockets when a move arrives through Redis", async () => {
    m.redis = true;
    await initializeWebSocketAdapter();
    const old = connect();
    subscriber.emit(
      "pmessage",
      "kaneo:ws:*:broadcast",
      "kaneo:ws:project:broadcast",
      JSON.stringify({
        projectId: "project",
        message: { type: "PROJECT_MOVED", projectId: "project" },
      }),
    );
    expect(old.close).toHaveBeenCalled();
  });
  it("closes local sockets even if Redis publication fails", async () => {
    m.redis = true;
    await initializeWebSocketAdapter();
    const old = connect();
    m.publish.mockRejectedValueOnce(new Error("Redis unavailable"));
    await expect(closeProjectConnections("project")).resolves.toBeUndefined();
    expect(old.close).toHaveBeenCalled();
  });
});

describe("workspace membership revocation", () => {
  it("preserves instance-admin access after membership removal, but forces account revocation", async () => {
    await initializeWebSocketAdapter();
    const ws = connect();
    m.admins.mockResolvedValue([{ userId: "user", role: "user,admin" }]);
    await revokeWorkspaceConnections("user", "old");
    expect(ws.close).not.toHaveBeenCalled();
    await revokeWorkspaceConnections("user", "old", { force: true });
    expect(ws.close).toHaveBeenCalled();
  });
  it("notifies user sockets even without an open project", async () => {
    await initializeWebSocketAdapter();
    const ws = { send: vi.fn(), close: vi.fn() };
    const conn = addUserConnection("user", ws as unknown as WSContext);
    try {
      await revokeWorkspaceConnections("user", "old");
      expect(ws.send).toHaveBeenCalledWith(
        JSON.stringify({
          type: "WORKSPACE_ACCESS_REVOKED",
          workspaceId: "old",
        }),
      );
    } finally {
      removeUserConnection("user", conn);
    }
  });

  it("keeps instance admins connected without workspace membership", async () => {
    vi.useFakeTimers();
    await initializeWebSocketAdapter();
    const ws = connect();
    m.members.mockResolvedValue([]);
    m.admins.mockResolvedValue([{ userId: "user", role: "admin" }]);
    broadcastToProject("project", update);
    await vi.advanceTimersByTimeAsync(100);
    expect(ws.send).toHaveBeenCalledWith(JSON.stringify(update));
    expect(ws.close).not.toHaveBeenCalled();
  });

  it("stops broadcasts after membership removal even when fan-out was missed", async () => {
    vi.useFakeTimers();
    await initializeWebSocketAdapter();
    const ws = connect();
    m.members.mockResolvedValue([]);
    broadcastToProject("project", update);
    await vi.advanceTimersByTimeAsync(100);
    expect(ws.send).not.toHaveBeenCalled();
    expect(ws.close).toHaveBeenCalledWith(1008, "Workspace access revoked");
  });
  it("closes only the removed member's workspace subscriptions", async () => {
    await initializeWebSocketAdapter();
    const removed = connect();
    const unrelated = connect("other-project", "other-workspace");
    await revokeWorkspaceConnections("user", "old");
    expect(removed.close).toHaveBeenCalledWith(
      1008,
      "Workspace access revoked",
    );
    expect(unrelated.close).not.toHaveBeenCalled();
  });
  it("revokes remote subscriptions through the user Redis channel", async () => {
    m.redis = true;
    m.admins.mockResolvedValue([{ role: "user" }]);
    m.members.mockResolvedValue([]);
    await initializeWebSocketAdapter();
    const ws = connect();
    subscriber.emit(
      "pmessage",
      "kaneo:ws-user:*:broadcast",
      "kaneo:ws-user:user:broadcast",
      JSON.stringify({
        userId: "user",
        origin: "remote-instance",
        message: { type: "WORKSPACE_ACCESS_REVOKED", workspaceId: "old" },
      }),
    );
    await vi.waitFor(() =>
      expect(ws.close).toHaveBeenCalledWith(1008, "Workspace access revoked"),
    );
  });
});

describe("project access revocation", () => {
  it("stops broadcasts to a member who lost project access even when the change was missed", async () => {
    vi.useFakeTimers();
    await initializeWebSocketAdapter();
    const ws = connect();
    m.projectAccess.mockResolvedValue([]);
    broadcastToProject("project", update);
    await vi.advanceTimersByTimeAsync(100);
    expect(ws.send).not.toHaveBeenCalled();
    expect(ws.close).toHaveBeenCalledWith(1008, "Project access revoked");
  });

  it("closes only inaccessible project sockets and notifies local and remote tabs", async () => {
    m.redis = true;
    await initializeWebSocketAdapter();
    const revoked = connect();
    const kept = connect("kept-project");
    const elsewhere = connect("other-project", "other-workspace");
    const tab = { send: vi.fn(), close: vi.fn() };
    const conn = addUserConnection("user", tab as unknown as WSContext);
    m.inaccessible.mockResolvedValue(["project"]);
    try {
      await projectAccessUpdated({ workspaceId: "old", userId: "user" });
      await vi.waitFor(() =>
        expect(revoked.close).toHaveBeenCalledWith(
          1008,
          "Project access revoked",
        ),
      );
      expect(m.inaccessible).toHaveBeenCalledWith("user", [
        "project",
        "kept-project",
      ]);
      expect(kept.close).not.toHaveBeenCalled();
      expect(elsewhere.close).not.toHaveBeenCalled();
      expect(tab.send).toHaveBeenCalledWith(
        JSON.stringify({ type: "PROJECT_ACCESS_CHANGED", workspaceId: "old" }),
      );
      expect(tab.close).not.toHaveBeenCalled();
      expect(m.publish).toHaveBeenCalledWith(
        "kaneo:ws-user:user:broadcast",
        expect.any(String),
      );
      expect(JSON.parse(m.publish.mock.calls[0]?.[1])).toMatchObject({
        userId: "user",
        message: { type: "PROJECT_ACCESS_CHANGED", workspaceId: "old" },
      });
    } finally {
      removeUserConnection("user", conn);
    }
  });

  it("keeps project sockets open when the access check fails", async () => {
    await initializeWebSocketAdapter();
    const ws = connect();
    m.inaccessible.mockRejectedValueOnce(new Error("database unavailable"));
    await projectAccessUpdated({ workspaceId: "old", userId: "user" });
    await vi.waitFor(() => expect(m.inaccessible).toHaveBeenCalled());
    await Promise.resolve();
    expect(ws.close).not.toHaveBeenCalled();
  });

  it("revokes remote project sockets on a Redis project access change", async () => {
    m.redis = true;
    await initializeWebSocketAdapter();
    const ws = connect();
    m.inaccessible.mockResolvedValue(["project"]);
    subscriber.emit(
      "pmessage",
      "kaneo:ws-user:*:broadcast",
      "kaneo:ws-user:user:broadcast",
      JSON.stringify({
        userId: "user",
        origin: "remote-instance",
        message: { type: "PROJECT_ACCESS_CHANGED", workspaceId: "old" },
      }),
    );
    await vi.waitFor(() =>
      expect(ws.close).toHaveBeenCalledWith(1008, "Project access revoked"),
    );
  });

  it("does not let a pending project access change replace a workspace revocation", async () => {
    vi.useFakeTimers();
    m.redis = true;
    await initializeWebSocketAdapter();
    m.publish.mockRejectedValueOnce(new Error("Redis unavailable"));
    m.publish.mockRejectedValueOnce(new Error("Redis unavailable"));
    await revokeWorkspaceConnections("user", "old", { force: true });
    await projectAccessUpdated({ workspaceId: "old", userId: "user" });
    expect(m.publish).toHaveBeenCalledTimes(2);
    await vi.advanceTimersByTimeAsync(1_000);
    const types = m.publish.mock.calls.map(
      ([, data]) => JSON.parse(data).message.type,
    );
    expect(
      types.filter((type) => type === "WORKSPACE_ACCESS_REVOKED"),
    ).toHaveLength(2);
    expect(
      types.filter((type) => type === "PROJECT_ACCESS_CHANGED"),
    ).toHaveLength(2);
    const retries = m.publish.mock.calls
      .slice(2)
      .map(([, data]) => JSON.parse(data));
    expect(retries).toContainEqual(
      expect.objectContaining({
        userId: "user",
        message: expect.objectContaining({
          type: "WORKSPACE_ACCESS_REVOKED",
          workspaceId: "old",
        }),
      }),
    );
    await vi.advanceTimersByTimeAsync(60_000);
    expect(m.publish).toHaveBeenCalledTimes(4);
  });

  it("rechecks local project sockets once per user after Redis reconnects", async () => {
    m.redis = true;
    await initializeWebSocketAdapter();
    const revoked = connect();
    const kept = connect("kept-project");
    const elsewhere = connect("other-project", "other-workspace");
    const colleague = connect("project", "old", "colleague");
    // The local refresh checks the same three projects in registration order.
    m.lookup
      .mockResolvedValueOnce([{ workspaceId: "old" }])
      .mockResolvedValueOnce([{ workspaceId: "old" }])
      .mockResolvedValueOnce([{ workspaceId: "other-workspace" }]);
    const members = [{ userId: "user" }, { userId: "colleague" }];
    m.members.mockResolvedValue(members);
    m.projectAccess.mockResolvedValue(members);
    const tab = { send: vi.fn(), close: vi.fn() };
    const colleagueTab = { send: vi.fn(), close: vi.fn() };
    const conn = addUserConnection("user", tab as unknown as WSContext);
    const colleagueConn = addUserConnection(
      "colleague",
      colleagueTab as unknown as WSContext,
    );
    m.inaccessible.mockImplementation(async (userId: string) =>
      userId === "user" ? ["project"] : [],
    );
    try {
      subscriber.emit("ready");
      await vi.waitFor(() =>
        expect(revoked.close).toHaveBeenCalledWith(
          1008,
          "Project access revoked",
        ),
      );
      expect(m.inaccessible).toHaveBeenCalledTimes(2);
      expect(m.inaccessible).toHaveBeenCalledWith("user", [
        "project",
        "kept-project",
        "other-project",
      ]);
      expect(m.inaccessible).toHaveBeenCalledWith("colleague", ["project"]);
      expect(kept.close).not.toHaveBeenCalled();
      expect(elsewhere.close).not.toHaveBeenCalled();
      expect(colleague.close).not.toHaveBeenCalled();
      expect(revoked.send).not.toHaveBeenCalled();
      expect(messages(colleague)).toEqual([resync]);
      await vi.waitFor(() =>
        expect(tab.send).toHaveBeenCalledWith(
          JSON.stringify({
            type: "PROJECT_ACCESS_CHANGED",
            workspaceId: "old",
          }),
        ),
      );
      expect(tab.send).toHaveBeenCalledOnce();
      expect(tab.close).not.toHaveBeenCalled();
      expect(colleagueTab.send).not.toHaveBeenCalled();
      expect(m.sync).toHaveBeenCalledWith("user", tab);
      expect(m.sync).toHaveBeenCalledWith("colleague", colleagueTab);
    } finally {
      removeUserConnection("user", conn);
      removeUserConnection("colleague", colleagueConn);
    }
  });

  it("keeps project sockets open when the reconnect recheck fails", async () => {
    m.redis = true;
    await initializeWebSocketAdapter();
    const ws = connect();
    const tab = { send: vi.fn(), close: vi.fn() };
    const conn = addUserConnection("user", tab as unknown as WSContext);
    m.inaccessible.mockRejectedValueOnce(new Error("database unavailable"));
    try {
      subscriber.emit("ready");
      await vi.waitFor(() => expect(m.inaccessible).toHaveBeenCalledOnce());
      await vi.waitFor(() => expect(m.sync).toHaveBeenCalled());
      await Promise.resolve();
      expect(ws.close).not.toHaveBeenCalled();
      expect(tab.send).not.toHaveBeenCalled();
    } finally {
      removeUserConnection("user", conn);
    }
  });
});

it("coalesces authorization checks across a bulk broadcast burst", async () => {
  vi.useFakeTimers();
  await initializeWebSocketAdapter();
  const connection = connect();
  for (let index = 0; index < 50; index++)
    broadcastToProject("project", { ...update, taskId: `task-${index}` });
  await vi.advanceTimersByTimeAsync(100);
  expect(connection.send).toHaveBeenCalledTimes(50);
  expect(m.members).toHaveBeenCalledTimes(1);
  expect(m.projectAccess).toHaveBeenCalledTimes(1);
});

it("keeps the final project batch in order while the first access check is pending", async () => {
  vi.useFakeTimers();
  await initializeWebSocketAdapter();
  const connection = connect();
  const members = Promise.withResolvers<Array<{ userId: string }>>();
  m.members.mockReturnValueOnce(members.promise);
  broadcastToProject("project", { ...update, taskId: "queued" });
  broadcastToProject("project", { ...update, taskId: "last" });

  const stopping = shutdownWebSocketAdapter();
  try {
    await vi.advanceTimersByTimeAsync(0);
    expect(connection.send).not.toHaveBeenCalled();
  } finally {
    members.resolve([{ userId: "user" }]);
    await stopping;
  }
  expect(m.members).toHaveBeenCalledOnce();
  expect(m.projectAccess).toHaveBeenCalledOnce();
  expect(
    connection.send.mock.calls.map(([payload]) => JSON.parse(payload).taskId),
  ).toEqual(["queued", "last"]);
});

function redisReorder(
  position: number,
  batch = "flush",
  excludeInitiatorId?: string,
) {
  subscriber.emit(
    "pmessage",
    "kaneo:ws:*:broadcast",
    "kaneo:ws:project:broadcast",
    JSON.stringify({
      projectId: "project",
      authorizationBatch: batch,
      excludeInitiatorId,
      message: {
        type: "TASKS_REORDERED",
        projectId: "project",
        tasks: [{ id: "task", position }],
      },
    }),
  );
}

function redisStatus(statusChangeId: string, excludeInitiatorId?: string) {
  for (const type of ["TASK_UPDATED", "TASK_RELATION_UPDATED"])
    subscriber.emit(
      "pmessage",
      "kaneo:ws:*:broadcast",
      "kaneo:ws:project:broadcast",
      JSON.stringify({
        projectId: "project",
        authorizationBatch: statusChangeId,
        excludeInitiatorId,
        message: { ...update, type, statusChangeId },
      }),
    );
}

it.each([false, true])(
  "advertises recovery only on authorized comment and field deliveries with Redis enabled = %s",
  async (redis) => {
    vi.useFakeTimers();
    m.redis = redis;
    await initializeWebSocketAdapter();
    const viewer = connect();
    const editor = connect("project", "old", "user", "editor");
    const denied = connect("project", "old", "denied");
    m.members.mockResolvedValue([{ userId: "user" }, { userId: "denied" }]);
    const comment = { ...update, type: "COMMENT_UPDATED" } as const;
    const field = { ...update, type: "TASK_CUSTOM_FIELD_UPDATED" } as const;
    for (const message of [comment, field, update])
      broadcastToProject("project", message, "editor");
    await vi.advanceTimersByTimeAsync(100);
    if (redis) {
      expect(
        m.publish.mock.calls.map(([, raw]) => JSON.parse(raw).message),
      ).toEqual([comment, field, update]);
      for (const [channel, raw] of m.publish.mock.calls)
        subscriber.emit("pmessage", "kaneo:ws:*:broadcast", channel, raw);
      await vi.advanceTimersByTimeAsync(0);
    }
    expect(messages(viewer)).toEqual([
      { ...comment, projectResync: true },
      { ...field, projectResync: true },
      update,
    ]);
    expect(editor.send).not.toHaveBeenCalled();
    expect(denied.send).not.toHaveBeenCalled();
    expect(denied.close).toHaveBeenCalledWith(1008, "Project access revoked");
  },
);

it("refreshes quiet sockets once per Redis recovery and keeps later status pairs scoped", async () => {
  vi.useFakeTimers();
  m.redis = true;
  await initializeWebSocketAdapter();
  const viewer = connect();
  const editor = connect("project", "old", "user", "editor");
  const quiet = connect("other-project");
  await vi.advanceTimersByTimeAsync(60_000);
  expect(viewer.send).not.toHaveBeenCalled();

  for (const id of ["first", "second"]) {
    subscriber.emit("ready");
    await vi.advanceTimersByTimeAsync(0);
    redisStatus(id, "editor");
    await vi.advanceTimersByTimeAsync(0);
    expect(messages(viewer)).toEqual([
      resync,
      { ...update, statusChangeId: id },
      { ...update, type: "TASK_RELATION_UPDATED", statusChangeId: id },
    ]);
    expect(messages(editor)).toEqual([resync]);
    expect(messages(quiet)).toEqual([
      { ...resync, projectId: "other-project" },
    ]);
    for (const ws of [viewer, editor, quiet]) ws.send.mockClear();
  }
  expect(m.publish).not.toHaveBeenCalled();
});

it("waits for a successful subscription after Redis rejects a recovery", async () => {
  vi.useFakeTimers();
  m.redis = true;
  await initializeWebSocketAdapter();
  const ws = connect();
  const subscribe = vi
    .spyOn(subscriber, "psubscribe")
    .mockRejectedValueOnce(new Error("offline"));
  try {
    subscriber.emit("ready");
    redisStatus("before");
    await vi.advanceTimersByTimeAsync(0);
    redisStatus("during");
    await vi.advanceTimersByTimeAsync(0);
    expect(ws.send).not.toHaveBeenCalled();
    expect(m.inaccessible).not.toHaveBeenCalled();
    subscriber.emit("ready");
    subscriber.emit("ready");
    await vi.advanceTimersByTimeAsync(1_000);
    expect(subscribe).toHaveBeenCalledTimes(2);
    expect(messages(ws)).toEqual([resync]);
  } finally {
    subscribe.mockRestore();
  }
});

it("retries a failed session check before refreshing any project sockets", async () => {
  vi.useFakeTimers();
  m.redis = true;
  await initializeWebSocketAdapter();
  const kept = connect("project", "old", "user", "kept", "session-a");
  const revoked = connect("project", "old", "user", "revoked", "session-b");
  m.credentials
    .mockRejectedValueOnce(new Error("offline"))
    .mockResolvedValue([{ id: "session-a" }]);
  subscriber.emit("ready");
  redisStatus("not-yet-authorized");
  await vi.advanceTimersByTimeAsync(999);
  expect(kept.send).not.toHaveBeenCalled();
  expect(revoked.send).not.toHaveBeenCalled();
  await vi.advanceTimersByTimeAsync(1);
  expect(m.credentials).toHaveBeenCalledTimes(2);
  expect(revoked.close).toHaveBeenCalledWith(4001, "Session ended");
  expect(revoked.send).not.toHaveBeenCalled();
  expect(messages(kept)).toEqual([resync]);
});

it("abandons old recovery batches on another gap or shutdown", async () => {
  vi.useFakeTimers();
  m.redis = true;
  await initializeWebSocketAdapter();
  const viewers = Array.from({ length: 17 }, () => connect());
  subscriber.emit("ready");
  await vi.advanceTimersByTimeAsync(50);
  subscriber.emit("ready");
  await vi.advanceTimersByTimeAsync(50);
  expect(messages(viewers[0])).toEqual([resync, resync]);
  expect(viewers[16].send).not.toHaveBeenCalled();
  await shutdownWebSocketAdapter();
  await vi.advanceTimersByTimeAsync(100);
  expect(viewers[16].send).not.toHaveBeenCalled();
});

it("reconnects only the project whose recovery access lookup failed", async () => {
  vi.useFakeTimers();
  m.redis = true;
  await initializeWebSocketAdapter();
  const failed = connect();
  const healthy = connect("other-project");
  m.lookup.mockRejectedValueOnce(new Error("offline"));
  subscriber.emit("ready");
  await vi.advanceTimersByTimeAsync(0);
  expect(failed.send).not.toHaveBeenCalled();
  expect(failed.close).toHaveBeenCalledWith(
    1011,
    "Broadcast access check failed",
  );
  expect(healthy.close).not.toHaveBeenCalled();
  expect(messages(healthy)).toEqual([
    { ...resync, projectId: "other-project" },
  ]);
});

it("paces the recovery and skips closed, replacement and revoked sockets", async () => {
  vi.useFakeTimers();
  m.redis = true;
  await initializeWebSocketAdapter();
  const viewers = Array.from({ length: 34 }, () => connect());
  const denied = connect("project", "old", "denied");
  m.members.mockResolvedValue([{ userId: "user" }, { userId: "denied" }]);
  subscriber.emit("ready");
  await vi.advanceTimersByTimeAsync(0);
  expect(viewers.filter((ws) => ws.send.mock.calls.length)).toHaveLength(16);
  removeConnection("project", tracked[33][1]);
  const replacement = connect();
  await vi.advanceTimersByTimeAsync(200);
  for (const ws of viewers.slice(0, -1)) expect(messages(ws)).toEqual([resync]);
  expect(viewers[33].send).not.toHaveBeenCalled();
  expect(replacement.send).not.toHaveBeenCalled();
  expect(denied.send).not.toHaveBeenCalled();
  expect(denied.close).toHaveBeenCalledWith(1008, "Project access revoked");
});

it("holds status delivery through Redis resubscription and access rechecks", async () => {
  vi.useFakeTimers();
  m.redis = true;
  await initializeWebSocketAdapter();
  const kept = connect();
  const revoked = connect("project", "old", "revoked");
  const all = [{ userId: "user" }, { userId: "revoked" }];
  m.members.mockResolvedValue(all);
  m.projectAccess.mockResolvedValue(all);
  const restored = Promise.withResolvers<void>();
  const access = Promise.withResolvers<string[]>();
  const subscribe = vi
    .spyOn(subscriber, "psubscribe")
    .mockReturnValueOnce(restored.promise);
  m.inaccessible.mockImplementation(async (id: string) =>
    id === "revoked" ? access.promise : [],
  );
  try {
    subscriber.emit("ready");
    redisStatus("queued");
    await vi.advanceTimersByTimeAsync(0);
    expect(kept.send).not.toHaveBeenCalled();
    expect(revoked.send).not.toHaveBeenCalled();
    expect(m.inaccessible).not.toHaveBeenCalled();
    restored.resolve();
    await vi.advanceTimersByTimeAsync(0);
    expect(m.inaccessible).toHaveBeenCalledTimes(2);
    expect(kept.send).not.toHaveBeenCalled();
    expect(revoked.send).not.toHaveBeenCalled();
    subscriber.emit("ready");
    redisStatus("later");
    access.resolve(["project"]);
    await vi.advanceTimersByTimeAsync(0);
    expect(revoked.close).toHaveBeenCalledWith(1008, "Project access revoked");
    expect(revoked.send).not.toHaveBeenCalled();
    expect(messages(kept)).toEqual([
      { ...update, statusChangeId: "queued" },
      { ...update, type: "TASK_RELATION_UPDATED", statusChangeId: "queued" },
      { ...update, statusChangeId: "later" },
      { ...update, type: "TASK_RELATION_UPDATED", statusChangeId: "later" },
      resync,
    ]);
    expect(subscribe).toHaveBeenCalledTimes(2);
    expect(subscribe).toHaveBeenCalledWith(
      "kaneo:ws:*:broadcast",
      "kaneo:ws-user:*:broadcast",
    );
  } finally {
    restored.resolve();
    access.resolve([]);
    subscribe.mockRestore();
  }
});

it("blocks an older broadcast while the subscriber checks for a missed revocation", async () => {
  vi.useFakeTimers();
  m.redis = true;
  await initializeWebSocketAdapter();
  const ws = connect();
  const members = Promise.withResolvers<Array<{ userId: string }>>();
  const access = Promise.withResolvers<string[]>();
  m.members.mockReturnValueOnce(members.promise);
  m.inaccessible.mockReturnValueOnce(access.promise);
  try {
    redisStatus("before");
    await vi.advanceTimersByTimeAsync(0);
    expect(m.members).toHaveBeenCalledOnce();
    subscriber.emit("ready");
    members.resolve([{ userId: "user" }]);
    await vi.advanceTimersByTimeAsync(0);
    expect(ws.send).not.toHaveBeenCalled();
    access.resolve(["project"]);
    await vi.advanceTimersByTimeAsync(0);
    expect(ws.close).toHaveBeenCalledWith(1008, "Project access revoked");
    expect(ws.send).not.toHaveBeenCalled();
  } finally {
    members.resolve([]);
    access.resolve([]);
  }
});

it.each(["flush", "next-flush"])(
  "keeps Redis reorders in arrival order when a second user joins during %s",
  async (batch) => {
    vi.useFakeTimers();
    m.redis = true;
    await initializeWebSocketAdapter();
    const first = connect();
    const members = Promise.withResolvers<Array<{ userId: string }>>();
    const both = [{ userId: "user" }, { userId: "other" }];
    m.members.mockReturnValueOnce(members.promise).mockResolvedValue(both);
    m.projectAccess.mockResolvedValue(both);
    redisReorder(1);
    try {
      await vi.advanceTimersByTimeAsync(0);
      const second = connect("project", "old", "other", "later");
      redisReorder(2, batch, "later");
      redisReorder(3, batch);
      await vi.advanceTimersByTimeAsync(0);
      expect(m.members).toHaveBeenCalledTimes(2);
      expect(first.send).not.toHaveBeenCalled();
      members.resolve([{ userId: "user" }]);
      await vi.advanceTimersByTimeAsync(0);
      const positions = (client: typeof first) =>
        client.send.mock.calls.map(
          ([payload]) => JSON.parse(payload).tasks[0].position,
        );
      expect(positions(first)).toEqual([1, 2, 3]);
      expect(positions(second)).toEqual([3]);
    } finally {
      members.resolve([]);
    }
  },
);

it("keeps later Redis updates behind a pending check even when an intermediate check fails", async () => {
  vi.useFakeTimers();
  m.redis = true;
  await initializeWebSocketAdapter();
  const conn = connect();
  const members = Promise.withResolvers<Array<{ userId: string }>>();
  m.members
    .mockReturnValueOnce(members.promise)
    .mockRejectedValueOnce(new Error("lookup failed"));
  redisReorder(1);
  try {
    await vi.advanceTimersByTimeAsync(0);
    redisReorder(2, "failed");
    await vi.advanceTimersByTimeAsync(0);
    redisReorder(3, "next");
    await vi.advanceTimersByTimeAsync(0);
    expect(m.members).toHaveBeenCalledTimes(3);
    expect(conn.send).not.toHaveBeenCalled();
  } finally {
    members.resolve([{ userId: "user" }]);
    await vi.advanceTimersByTimeAsync(0);
  }
  expect(
    conn.send.mock.calls.map(
      ([payload]) => JSON.parse(payload).tasks[0].position,
    ),
  ).toEqual([1, 3]);
});

it("checks a new workspace without waiting for the old project's Redis delivery", async () => {
  vi.useFakeTimers();
  m.redis = true;
  await initializeWebSocketAdapter();
  const old = connect();
  const lookup = Promise.withResolvers<Array<{ workspaceId: string }>>();
  m.lookup
    .mockReturnValueOnce(lookup.promise)
    .mockResolvedValue([{ workspaceId: "new" }]);
  redisReorder(1);
  try {
    await vi.advanceTimersByTimeAsync(0);
    await closeProjectConnections("project");
    const fresh = connect("project", "new");
    redisReorder(2);
    await vi.advanceTimersByTimeAsync(0);
    expect(fresh.send).toHaveBeenCalledTimes(1);
    expect(fresh.close).not.toHaveBeenCalled();
  } finally {
    lookup.resolve([{ workspaceId: "old" }]);
    await vi.advanceTimersByTimeAsync(0);
  }
  expect(
    old.send.mock.calls.map(([payload]) => JSON.parse(payload).type),
  ).toEqual(["PROJECT_MOVED"]);
});

it("applies a newer access denial before letting a slow authorized response through", async () => {
  vi.useFakeTimers();
  m.redis = true;
  await initializeWebSocketAdapter();
  const conn = connect();
  const members = Promise.withResolvers<Array<{ userId: string }>>();
  m.members.mockReturnValueOnce(members.promise).mockResolvedValueOnce([]);
  redisReorder(1);
  redisReorder(2);
  try {
    await vi.advanceTimersByTimeAsync(0);
    expect(m.members).toHaveBeenCalledOnce();
    redisReorder(3, "revoked");
    await vi.advanceTimersByTimeAsync(0);
    expect(m.members).toHaveBeenCalledTimes(2);
    expect(conn.close).toHaveBeenCalledWith(1008, "Workspace access revoked");
  } finally {
    members.resolve([{ userId: "user" }]);
    await vi.advanceTimersByTimeAsync(0);
  }
  expect(conn.send).not.toHaveBeenCalled();
});

it("drops a timed-out archive refresh without disconnecting user sockets", async () => {
  vi.useFakeTimers();
  m.redis = true;
  await initializeWebSocketAdapter();
  const ws = { send: vi.fn(), close: vi.fn() };
  const conn = addUserConnection("user", ws as unknown as WSContext);
  const delayed = Promise.withResolvers<Array<{ userId: string }>>();
  m.members.mockReturnValueOnce(delayed.promise);
  const refresh = () =>
    subscriber.emit(
      "pmessage",
      "kaneo:ws:*:broadcast",
      "kaneo:ws:project:broadcast",
      JSON.stringify({
        projectId: "project",
        message: {
          type: "WORKSPACE_PROJECTS_CHANGED",
          projectId: "project",
          workspaceId: "old",
        },
      }),
    );
  try {
    refresh();
    await vi.advanceTimersByTimeAsync(5000);
    delayed.resolve([{ userId: "user" }]);
    await vi.advanceTimersByTimeAsync(0);
    expect(ws.send).not.toHaveBeenCalled();
    expect(ws.close).not.toHaveBeenCalled();
    refresh();
    await vi.advanceTimersByTimeAsync(0);
    expect(messages(ws)).toEqual([
      { type: "WORKSPACE_PROJECTS_CHANGED", workspaceId: "old" },
    ]);
  } finally {
    delayed.resolve([]);
    removeUserConnection("user", conn);
  }
});

it("reconnects affected sockets when a stuck lookup blocks Redis delivery", async () => {
  vi.useFakeTimers();
  m.redis = true;
  await initializeWebSocketAdapter();
  const first = connect();
  const delayed = Promise.withResolvers<Array<{ userId: string }>>();
  m.members.mockReturnValueOnce(delayed.promise);
  redisReorder(1);
  try {
    await vi.advanceTimersByTimeAsync(0);
    const later = connect();
    redisReorder(2, "next");
    await vi.advanceTimersByTimeAsync(4999);
    expect(first.close).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1);
    expect(first.close).toHaveBeenCalledWith(
      1011,
      "Broadcast access check timed out",
    );
    expect(later.close).not.toHaveBeenCalled();
    expect(
      later.send.mock.calls.map(
        ([payload]) => JSON.parse(payload).tasks[0].position,
      ),
    ).toEqual([2]);
  } finally {
    delayed.resolve([{ userId: "user" }]);
    await vi.advanceTimersByTimeAsync(0);
  }
  expect(first.send).not.toHaveBeenCalled();
});

it("still revokes local subscriptions when the post-removal role lookup fails", async () => {
  await initializeWebSocketAdapter();
  const ws = connect();
  m.admins.mockRejectedValueOnce(new Error("database unavailable"));
  await expect(
    revokeWorkspaceConnections("user", "old"),
  ).resolves.toBeUndefined();
  expect(ws.close).toHaveBeenCalledWith(1008, "Workspace access revoked");
});

it("drops a queued membership revocation when access is restored before Redis recovery", async () => {
  vi.useFakeTimers();
  m.redis = true;
  await initializeWebSocketAdapter();
  m.publish.mockRejectedValueOnce(new Error("Redis unavailable"));
  await revokeWorkspaceConnections("user", "old", { role: "user" });
  const reconnected = connect();
  m.members.mockResolvedValue([{ userId: "user" }]);
  await vi.advanceTimersByTimeAsync(60_000);
  expect(m.publish).toHaveBeenCalledTimes(1);
  expect(reconnected.close).not.toHaveBeenCalled();
});

it("retries a membership revocation while access remains absent", async () => {
  vi.useFakeTimers();
  m.redis = true;
  await initializeWebSocketAdapter();
  m.members.mockResolvedValue([]);
  m.publish.mockRejectedValueOnce(new Error("Redis unavailable"));
  await revokeWorkspaceConnections("user", "old", { role: "user" });
  await vi.advanceTimersByTimeAsync(1_000);
  expect(m.publish).toHaveBeenCalledTimes(2);
});

it("returns after local revocation while Redis PUBLISH remains queued", async () => {
  vi.useFakeTimers();
  m.redis = true;
  await initializeWebSocketAdapter();
  const ws = connect();
  const pending = Promise.withResolvers<number>();
  m.publish.mockReturnValueOnce(pending.promise);
  await expect(
    revokeWorkspaceConnections("user", "old", { force: true }),
  ).resolves.toBeUndefined();
  expect(ws.close).toHaveBeenCalled();
  await vi.advanceTimersByTimeAsync(60_000);
  expect(m.publish).toHaveBeenCalledTimes(1);
  pending.resolve(1);
  await vi.advanceTimersByTimeAsync(60_000);
  expect(m.publish).toHaveBeenCalledTimes(1);
});
it("revokes every project subscription for a deleted user regardless of membership", async () => {
  const first = connect();
  const second = connect("other", "implicit-admin-workspace");
  await revokeUserConnections("user");
  expect(first.close).toHaveBeenCalledWith(1008, "User access revoked");
  expect(second.close).toHaveBeenCalledWith(1008, "User access revoked");
});
it("revokes all remote subscriptions on a deleted-user Redis message", async () => {
  m.redis = true;
  await initializeWebSocketAdapter();
  const ws = connect("other", "implicit-admin-workspace");
  subscriber.emit(
    "pmessage",
    "kaneo:ws-user:*:broadcast",
    "kaneo:ws-user:user:broadcast",
    JSON.stringify({
      userId: "user",
      message: { type: "USER_ACCESS_REVOKED" },
    }),
  );
  expect(ws.close).toHaveBeenCalledWith(1008, "User access revoked");
});

vi.mock("../../../apps/api/src/ws/project-read-access", () => ({
  getProjectReadAccess: async (
    _workspaceId: string,
    recipients: Array<{ userId: string; apiKeyId?: string }>,
  ) => ({
    readers: new Set(recipients.map((conn) => conn.userId)),
    apiKeys: new Map(
      recipients.flatMap((conn) =>
        conn.apiKeyId ? [[conn.apiKeyId, conn.userId] as const] : [],
      ),
    ),
  }),
}));
