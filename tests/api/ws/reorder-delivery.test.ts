import type { WSContext } from "hono/ws";
import { afterEach, expect, it, vi } from "vite-plus/test";
import { publishEvent } from "../../../apps/api/src/events";
import {
  addConnection,
  initializeWebSocketAdapter,
  removeConnection,
  shutdownWebSocketAdapter,
} from "../../../apps/api/src/ws";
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
            ? Promise.resolve([{ userId: "observer" }])
            : { limit: async () => [{ workspaceId: "workspace" }] },
      }),
    }),
  },
}));
vi.mock("../../../apps/api/src/redis", () => ({
  isRedisConfigured: () => false,
  closeRedis: vi.fn(),
}));
afterEach(async () => {
  await shutdownWebSocketAdapter();
  vi.useRealTimers();
});
it("delivers both committed reorders through the real subscriber and local adapter", async () => {
  vi.useFakeTimers();
  await initializeWebSocketAdapter();
  const ws = { send: vi.fn(), close: vi.fn() };
  const connection = addConnection(
    "project",
    ws as unknown as WSContext,
    "observer",
    "window",
    "workspace",
  );
  const tasks = [
    { id: "one", position: 1, status: "to-do" },
    { id: "two", position: 0, status: "to-do" },
  ];
  const batches = [
    tasks,
    tasks.map((task) => ({ ...task, position: 1 - task.position })),
  ];
  try {
    for (const batch of batches)
      await publishEvent(
        "tasks.reordered",
        { projectId: "project", userId: "actor", tasks: batch },
        { waitForHandlers: true },
      );
    await vi.advanceTimersByTimeAsync(100);
    expect(ws.send.mock.calls.map(([message]) => JSON.parse(message))).toEqual(
      batches.map((batch) => ({
        type: "TASKS_REORDERED",
        projectId: "project",
        tasks: batch,
      })),
    );
  } finally {
    removeConnection("project", connection);
  }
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
