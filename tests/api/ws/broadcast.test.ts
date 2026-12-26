import type { WSContext } from "hono/ws";
import { afterEach, beforeEach, expect, it, vi } from "vite-plus/test";
import { eventContext, publishEvent } from "../../../apps/api/src/events";
import {
  addConnection,
  broadcastToProject,
  initializeWebSocketAdapter,
  removeConnection,
  shutdownWebSocketAdapter,
} from "../../../apps/api/src/ws";

vi.mock("../../../apps/api/src/redis", () => ({
  isRedisConfigured: () => false,
}));
vi.mock("../../../apps/api/src/task/get-subtask-parent-projects", () => ({
  getSubtaskChildren: async () => [],
}));
vi.mock(
  "../../../apps/api/src/project-access/filter-users-with-project-access",
  () => ({
    filterUsersWithProjectAccess: async () => new Set(["user"]),
  }),
);
vi.mock("../../../apps/api/src/database", () => ({
  default: {
    select: (fields: Record<string, unknown>) => ({
      from: () => ({
        where: () =>
          fields.userId
            ? Promise.resolve([{ userId: "user" }])
            : { limit: async () => [{ workspaceId: "workspace" }] },
      }),
    }),
  },
}));
vi.mock("../../../apps/api/src/ws/project-read-access", () => ({
  getProjectReadAccess: async () => ({
    readers: new Set(["user"]),
    apiKeys: new Map(),
  }),
}));

const connections: Array<[string, ReturnType<typeof addConnection>]> = [];
function connect(projectId = "project", initiatorId = "observer") {
  const received: unknown[] = [];
  const ws = {
    send: (text: string) => received.push(JSON.parse(text)),
    close: vi.fn(),
  };
  connections.push([
    projectId,
    addConnection(
      projectId,
      ws as unknown as WSContext,
      "user",
      initiatorId,
      "workspace",
    ),
  ]);
  return received;
}

beforeEach(async () => {
  vi.useFakeTimers();
  await initializeWebSocketAdapter();
});
afterEach(async () => {
  await shutdownWebSocketAdapter();
  for (const [id, connection] of connections.splice(0))
    removeConnection(id, connection);
  vi.useRealTimers();
});

it("batches a new task for the other tab on the same project only", async () => {
  const observer = connect();
  const initiator = connect("project", "self");
  const otherProject = connect("other");
  const task = { projectId: "project", taskId: "t1" };
  await eventContext.run({ initiatorId: "self" }, () =>
    publishEvent("task.created", task, { waitForHandlers: true }),
  );
  expect(observer).toHaveLength(0);
  await vi.advanceTimersByTimeAsync(100);
  expect(observer).toEqual([
    {
      type: "TASK_CREATED",
      ...task,
    },
  ]);
  expect(initiator).toHaveLength(0);
  expect(otherProject).toHaveLength(0);
});

it("preserves a link refresh when a later unrelated project update shares its batch", async () => {
  const received = connect();
  await publishEvent(
    "project.updated",
    { projectId: "project", linksChanged: true },
    { waitForHandlers: true },
  );
  await publishEvent(
    "project.updated",
    { projectId: "project" },
    { waitForHandlers: true },
  );
  await vi.advanceTimersByTimeAsync(100);
  expect(received).toEqual([
    {
      type: "PROJECT_UPDATED",
      projectId: "project",
      linksChanged: true,
    },
  ]);
});

it("keeps the title-change hint without broadcasting private titles", async () => {
  const received = connect();
  const task = { projectId: "project", taskId: "t1" };
  await publishEvent(
    "task.title_changed",
    { ...task, newTitle: "Private" },
    { waitForHandlers: true },
  );
  broadcastToProject("project", { type: "TASK_UPDATED", ...task });
  await vi.advanceTimersByTimeAsync(100);
  expect(received).toEqual([
    {
      type: "TASK_UPDATED",
      ...task,
      taskTitleChanged: true,
    },
  ]);
});

it("delivers both committed reorders through the real subscriber and local adapter", async () => {
  const received = connect();
  const tasks = [
    { id: "one", position: 1, status: "to-do" },
    { id: "two", position: 0, status: "to-do" },
  ];
  const batches = [
    tasks,
    tasks.map((task) => ({ ...task, position: 1 - task.position })),
  ];
  for (const batch of batches)
    await publishEvent(
      "tasks.reordered",
      { projectId: "project", userId: "actor", tasks: batch },
      { waitForHandlers: true },
    );
  await vi.advanceTimersByTimeAsync(100);
  expect(received).toEqual(
    batches.map((batch) => ({
      type: "TASKS_REORDERED",
      projectId: "project",
      tasks: batch,
    })),
  );
});
