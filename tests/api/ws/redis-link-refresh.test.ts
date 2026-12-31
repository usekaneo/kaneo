import { expect, it, vi } from "vite-plus/test";
import { RedisBroadcastAdapter } from "../../../apps/api/src/ws/redis-broadcast-adapter";

const mocks = vi.hoisted(() => ({
  on: vi.fn(),
  off: vi.fn(),
  publish: vi.fn().mockResolvedValue(1),
  psubscribe: vi.fn().mockResolvedValue(undefined),
  punsubscribe: vi.fn().mockResolvedValue(undefined),
}));
vi.mock("../../../apps/api/src/redis", () => ({
  getRedisSub: () => mocks,
  getRedisPub: () => mocks,
  closeRedis: async () => {},
}));

it.each([
  {
    type: "TASK_UPDATED",
    projectId: "project",
    taskId: "task",
    statusChangeId: "change",
  },
  {
    type: "TASK_RELATION_UPDATED",
    projectId: "project",
    taskId: "",
    statusTaskId: "task",
    statusChangeId: "change",
  },
  { type: "COMMENT_UPDATED", projectId: "project", taskId: "task" },
  {
    type: "WORKSPACE_PROJECTS_CHANGED",
    projectId: "project",
    workspaceId: "workspace",
  },
  {
    type: "PROJECT_UPDATED",
    projectId: "project",
    linksChanged: true,
    taskTitleChanged: true,
  },
  {
    type: "TASKS_REORDERED",
    projectId: "project",
    tasks: [{ id: "task", position: null, status: "planned" }],
  },
])("preserves refresh hints and legacy positions on $type", async (message) => {
  const adapter = new RedisBroadcastAdapter();
  const receive = vi.fn();
  await adapter.subscribe(receive);
  try {
    const handle = mocks.on.mock.calls.findLast(
      ([event]) => event === "pmessage",
    )![1];
    const broadcast = { projectId: "project", message };
    handle(
      "kaneo:ws:*:broadcast",
      "kaneo:ws:project:broadcast",
      JSON.stringify({
        ...broadcast,
        message: { ...message, projectResync: true },
      }),
    );
    expect(receive).toHaveBeenCalledExactlyOnceWith(broadcast);
  } finally {
    await adapter.shutdown();
  }
});

it("delivers only task and project IDs on the matching Redis channel for a custom field change", async () => {
  const adapter = new RedisBroadcastAdapter();
  const receive = vi.fn();
  const error = vi.spyOn(console, "error").mockImplementation(() => {});
  await adapter.subscribe(receive);
  try {
    const handle = mocks.on.mock.calls.findLast(
      ([event]) => event === "pmessage",
    )![1];
    const message = {
      type: "TASK_CUSTOM_FIELD_UPDATED" as const,
      projectId: "project",
      taskId: "task",
    };
    const broadcast = { projectId: "project", message };
    await adapter.publish(broadcast);
    expect(mocks.publish).toHaveBeenCalledExactlyOnceWith(
      "kaneo:ws:project:broadcast",
      JSON.stringify(broadcast),
    );
    const send = (channel: string, data: unknown) =>
      handle(
        "kaneo:ws:*:broadcast",
        `kaneo:ws:${channel}:broadcast`,
        JSON.stringify({ projectId: "project", message: data }),
      );
    send("other", message);
    send("project", { ...message, projectId: "other" });
    send("project", { ...message, taskId: undefined });
    send("project", { ...message, taskId: "" });
    send("project", {
      ...message,
      projectResync: true,
      fieldName: "Private",
      newValue: "Secret",
      sourceTaskId: "other",
    });
    expect(receive).toHaveBeenCalledExactlyOnceWith({
      projectId: "project",
      message,
    });
  } finally {
    error.mockRestore();
    await adapter.shutdown();
  }
});

it("waits for inbound project and user deliveries before closing Redis", async () => {
  const adapter = new RedisBroadcastAdapter();
  const project = Promise.withResolvers<void>();
  const user = Promise.withResolvers<void>();
  const finished: string[] = [];
  await adapter.subscribe(async () => {
    await project.promise;
    finished.push("project");
  });
  await adapter.subscribeToUser(async () => {
    await user.promise;
    finished.push("user");
  });
  const [projectMessage, userMessage] = mocks.on.mock.calls
    .filter(([event]) => event === "pmessage")
    .slice(-2)
    .map(([, handle]) => handle);
  projectMessage(
    "kaneo:ws:*:broadcast",
    "kaneo:ws:project:broadcast",
    JSON.stringify({
      projectId: "project",
      message: { type: "PROJECT_UPDATED", projectId: "project" },
    }),
  );
  userMessage(
    "kaneo:ws-user:*:broadcast",
    "kaneo:ws-user:user:broadcast",
    JSON.stringify({
      userId: "user",
      message: { type: "NOTIFICATION_CREATED" },
    }),
  );
  const shutdown = adapter.shutdown().then(() => finished.push("shutdown"));
  await new Promise((resolve) => setImmediate(resolve));
  project.resolve();
  await new Promise((resolve) => setImmediate(resolve));
  user.resolve();
  await shutdown;
  expect(finished).toEqual(["project", "user", "shutdown"]);
});
