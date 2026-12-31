import type { WSContext } from "hono/ws";
import { afterEach, beforeEach, expect, it, vi } from "vite-plus/test";
import { eventContext, publishEvent } from "../../../apps/api/src/events";
import { publishTaskMutation } from "../../../apps/api/src/task/controllers/task-mutation-effects";
import type { ProjectBroadcastMessage } from "../../../apps/api/src/ws/broadcast-adapter";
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
  getSubtaskParentProjects: async () => [
    { projectId: "project" },
    { projectId: "parent" },
  ],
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
  const received: ProjectBroadcastMessage[] = [];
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

const task = {
  id: "t1",
  projectId: "project",
  title: "Private",
  status: "todo",
  columnId: "first",
};

it.each(["before", "after"])(
  "keeps a full refresh queued %s a single status edit",
  async (order) => {
    const observer = connect();
    const initiator = connect("project", "self");
    const parent = connect("parent", "self");
    const full = () =>
      publishEvent("subtask-parents.refresh", {
        projects: [{ projectId: "project" }],
      });
    if (order === "before") await full();
    await eventContext.run({ initiatorId: "self" }, () =>
      publishTaskMutation(
        task,
        { ...task, status: "done", columnId: "last" },
        "user",
        { workspaceId: "workspace", fields: ["status"] },
      ),
    );
    if (order === "after") await full();
    await vi.advanceTimersByTimeAsync(100);

    const refresh = {
      type: "TASK_RELATION_UPDATED",
      projectId: "project",
      taskId: "",
    };
    expect(initiator).toEqual([refresh]);
    expect(parent).toEqual([{ ...refresh, projectId: "parent" }]);
    const pair = observer.filter((message) => message.statusChangeId);
    const statusChangeId = pair[0]?.statusChangeId;
    expect(statusChangeId).toBeTruthy();
    expect(pair).toEqual([
      {
        type: "TASK_UPDATED",
        projectId: task.projectId,
        taskId: task.id,
        statusChangeId,
      },
      { ...refresh, statusTaskId: task.id, statusChangeId },
    ]);
    expect(observer).toContainEqual(refresh);
  },
);

it("keeps a separate relation hint for each child edited in one flush", async () => {
  const observer = connect();
  for (const id of ["child-a", "child-b"]) {
    await publishTaskMutation(
      { ...task, id },
      { ...task, id, status: "done", columnId: "last" },
      "user",
      { workspaceId: "workspace", fields: ["status"] },
    );
  }
  await vi.advanceTimersByTimeAsync(100);
  expect(observer).toHaveLength(4);
  for (const id of ["child-a", "child-b"]) {
    const update = observer.find((message) => message.taskId === id);
    expect(update?.statusChangeId).toBeTruthy();
    expect(observer).toContainEqual({
      type: "TASK_RELATION_UPDATED",
      projectId: "project",
      taskId: "",
      statusTaskId: id,
      statusChangeId: update?.statusChangeId,
    });
  }
});

it("keeps column repairs and batched edits on the full refresh path", async () => {
  const observer = connect();
  await publishTaskMutation(task, { ...task, columnId: "second" }, "user", {
    workspaceId: "workspace",
    fields: ["status"],
  });
  await publishTaskMutation(task, { ...task, status: "done" }, "user", {
    workspaceId: "workspace",
    fields: ["status"],
    skipRelationRefresh: true,
  });
  await vi.advanceTimersByTimeAsync(100);
  expect(observer).toEqual([
    { type: "TASK_RELATION_UPDATED", projectId: "project", taskId: "" },
    { type: "TASK_UPDATED", projectId: "project", taskId: task.id },
  ]);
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
