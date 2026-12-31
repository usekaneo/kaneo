import type { WSContext } from "hono/ws";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import { eventContext, publishEvent } from "../../../apps/api/src/events";
import {
  addConnection,
  initializeWebSocketAdapter,
  removeConnection,
  shutdownWebSocketAdapter,
} from "../../../apps/api/src/ws";

const m = vi.hoisted(() => ({
  redis: false,
  publish: vi.fn(),
  sub: {
    on: vi.fn(),
    off: vi.fn(),
    psubscribe: vi.fn(),
    punsubscribe: vi.fn(),
  },
}));
vi.mock("../../../apps/api/src/redis", () => ({
  isRedisConfigured: () => m.redis,
  getRedisPub: () => ({ publish: m.publish }),
  getRedisSub: () => m.sub,
  closeRedis: vi.fn(),
}));
afterEach(async () => {
  await shutdownWebSocketAdapter();
  vi.clearAllMocks();
});

describe("awaited label deletion broadcasts", () => {
  it("delivers immediately through the real in-memory adapter and excludes the initiator", async () => {
    m.redis = false;
    await initializeWebSocketAdapter();
    const connections: Array<[string, ReturnType<typeof addConnection>]> = [];
    function connect(projectId: string, userId: string, initiatorId: string) {
      const ws = { send: vi.fn() };
      connections.push([
        projectId,
        addConnection(
          projectId,
          ws as unknown as WSContext,
          userId,
          initiatorId,
          "workspace",
        ),
      ]);
      return ws;
    }
    const observer = connect("project", "observer", "other");
    const initiator = connect("project", "initiator", "self");
    const foreign = connect("foreign", "foreign", "another");
    try {
      await eventContext.run({ initiatorId: "self" }, () =>
        publishEvent(
          "task.label_deleted",
          { projectId: "project", taskId: "task" },
          { waitForHandlers: true },
        ),
      );
      expect(observer.send).toHaveBeenCalledTimes(1);
      expect(JSON.parse(observer.send.mock.calls[0]?.[0])).toEqual({
        type: "TASK_LABEL_UPDATED",
        projectId: "project",
        taskId: "task",
      });
      expect(initiator.send).not.toHaveBeenCalled();
      expect(foreign.send).not.toHaveBeenCalled();
    } finally {
      for (const [project, connection] of connections)
        removeConnection(project, connection);
    }
  });

  it("does not complete the event while the real Redis adapter is awaiting publication", async () => {
    m.redis = true;
    const publishing = Promise.withResolvers<void>();
    const gate = Promise.withResolvers<void>();
    m.publish.mockImplementation(() => {
      publishing.resolve();
      return gate.promise;
    });
    await initializeWebSocketAdapter();
    let completed = false;
    const operation = publishEvent(
      "task.label_deleted",
      { projectId: "project", taskId: "task" },
      { waitForHandlers: true },
    ).then(() => {
      completed = true;
    });
    try {
      await publishing.promise;
      expect(m.publish).toHaveBeenCalledOnce();
      expect(completed).toBe(false);
      expect(m.publish).toHaveBeenCalledWith(
        "kaneo:ws:project:broadcast",
        expect.any(String),
      );
      expect(JSON.parse(m.publish.mock.calls[0]?.[1])).toMatchObject({
        projectId: "project",
        message: { type: "TASK_LABEL_UPDATED", taskId: "task" },
      });
    } finally {
      gate.resolve();
    }
    await operation;
    expect(completed).toBe(true);
  });
});

vi.mock(
  "../../../apps/api/src/project-access/filter-users-with-project-access",
  () => ({
    filterUsersWithProjectAccess: async (userIds: Iterable<string>) =>
      new Set(userIds),
  }),
);
vi.mock("../../../apps/api/src/database", () => ({
  default: {
    select: (fields: Record<string, unknown>) => ({
      from: () => ({
        where: () =>
          fields.userId
            ? Promise.resolve([
                { userId: "observer" },
                { userId: "initiator" },
                { userId: "foreign" },
              ])
            : { limit: async () => [{ workspaceId: "workspace" }] },
      }),
    }),
  },
}));

vi.mock("../../../apps/api/src/ws/project-read-access", () => ({
  getProjectReadAccess: async () => ({
    readers: new Set(["observer", "initiator", "foreign"]),
    apiKeys: new Map(),
  }),
}));
