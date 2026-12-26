import { inspect } from "node:util";
import { eq } from "drizzle-orm";
import {
  afterAll,
  beforeAll,
  beforeEach,
  expect,
  it,
  vi,
} from "vite-plus/test";
import { plugins, post } from "./helpers/outgoing-webhooks";
import db, { schema } from "../../apps/api/src/database";
import { subscribeToEvent } from "../../apps/api/src/events";
import { drainEventWork } from "../../apps/api/src/events/pending";
import { OutboundRequestError } from "../../apps/api/src/utils/outbound-request";
import * as notificationClaims from "../../apps/api/src/plugins/description-notifications/claim";
import { deliverDescriptionNotifications } from "../../apps/api/src/plugins/description-notifications/deliver";
import {
  initializeEventSubscriptions,
  registerPlugin,
} from "../../apps/api/src/plugins/registry";
import {
  initializeScheduler,
  shutdownScheduler,
} from "../../apps/api/src/scheduler";
import moveTask from "../../apps/api/src/task/controllers/move-task";
import { patchTask } from "../../apps/api/src/task/controllers/patch-task";
import updateTaskDescription from "../../apps/api/src/task/controllers/update-task-description";
import {
  addConnection,
  initializeWebSocketAdapter,
  removeConnection,
  shutdownWebSocketAdapter,
} from "../../apps/api/src/ws";
import { resetTestDatabase } from "./helpers/database";
import {
  createProjectFixture,
  createWorkspaceMember,
} from "./helpers/fixtures";
import { addWorkspaceMember } from "./helpers/project-access/add-workspace-member";

const sync = vi.fn(async () => {});
const edits = vi.fn(async () => {});

beforeAll(async () => {
  vi.stubEnv("REDIS_URL", "");
  vi.stubEnv("REDIS_SENTINELS", "");
  vi.stubEnv("REDIS_CLUSTER_NODES", "");
  await initializeWebSocketAdapter();
  for (const plugin of plugins) registerPlugin(plugin);
  registerPlugin({
    type: "github",
    name: "GitHub",
    onTaskDescriptionChanged: sync,
    validateConfig: async () => ({ valid: true }),
  });
  initializeEventSubscriptions();
  await subscribeToEvent("task.description_changed", edits);
});

afterAll(async () => {
  await shutdownWebSocketAdapter();
  vi.unstubAllEnvs();
});

beforeEach(async () => {
  await resetTestDatabase();
  vi.clearAllMocks();
});

const webhookUrl = "https://outgoing.example.test/hooks/kaneo";
const events = { taskDescriptionChanged: true, taskTitleChanged: true };

async function fixture(types = ["generic-webhook"]) {
  const { workspace, user } = await createWorkspaceMember();
  const other = await addWorkspaceMember(workspace.id);
  const { project } = await createProjectFixture({ workspaceId: workspace.id });
  await db.insert(schema.integrationTable).values(
    types.map((type) => ({
      projectId: project.id,
      type,
      isActive: true,
      config: JSON.stringify({
        ...(type === "telegram"
          ? { botToken: "00000000:" + "x".repeat(35), chatId: "test" }
          : { webhookUrl }),
        events,
      }),
    })),
  );
  const [task] = await db
    .insert(schema.taskTable)
    .values({ projectId: project.id, title: "Test", description: "Original" })
    .returning();
  const save = (description: string, currentUserId = user.id) =>
    updateTaskDescription({ id: task!.id, description, currentUserId });
  return { save, task: task!, user, other, project, workspace };
}

const pending = schema.taskDescriptionNotificationTable;

async function makeDue() {
  await db.update(pending).set({ dueAt: new Date(0) });
}

it("coalesces four saves for each chat and webhook while syncing every edit", async () => {
  const { save, other } = await fixture([
    ...plugins.map(({ type }) => type),
    "github",
  ]);
  for (const text of ["one", "one two", "one two three"]) {
    expect((await save(text)).description).toBe(text);
    await drainEventWork();
  }
  await makeDue();
  await save("one two three four", other.id);
  await drainEventWork();
  expect(sync).toHaveBeenCalledTimes(4);
  expect(edits).toHaveBeenCalledTimes(4);
  await deliverDescriptionNotifications();
  for (const send of Object.values(post)) expect(send).not.toHaveBeenCalled();

  await makeDue();
  await Promise.all([
    deliverDescriptionNotifications(),
    deliverDescriptionNotifications(),
  ]);
  for (const send of Object.values(post)) {
    expect(send).toHaveBeenCalledOnce();
    expect(JSON.stringify(send.mock.calls[0]?.[1])).toContain(
      "one two three four",
    );
  }
  expect(post.webhook.mock.calls[0]?.[1]).toMatchObject({
    event: "task.description_changed",
    actor: { id: other.id, name: other.name },
    data: { oldDescription: "Original", newDescription: "one two three four" },
  });
  expect(await db.select().from(pending)).toHaveLength(0);
});

it("sends no notification when autosaves undo the change before delivery", async () => {
  const { save } = await fixture(plugins.map(({ type }) => type));
  await save("Draft");
  await save("Original");
  await makeDue();
  await deliverDescriptionNotifications();
  for (const send of Object.values(post)) expect(send).not.toHaveBeenCalled();
  expect(await db.select().from(pending)).toHaveLength(0);
});

it("keeps mentions, activity and title notifications immediate on a mixed edit", async () => {
  const { user, other, task, workspace } = await fixture();
  const description = `<kaneo-mention id="${other.id}">Other</kaneo-mention>`;
  await patchTask(task.id, workspace.id, user.id, {
    title: "Now",
    description,
  });
  await drainEventWork();
  expect(await db.query.notificationTable.findFirst()).toMatchObject({
    userId: other.id,
    type: "task_mention",
  });
  expect(await db.query.activityTable.findFirst()).toMatchObject({
    type: "title_changed",
    taskId: task.id,
  });
  expect(post.webhook).toHaveBeenCalledOnce();
  expect(post.webhook.mock.calls[0]?.[1].event).toBe("task.title_changed");
  await makeDue();
  await deliverDescriptionNotifications();
  expect(post.webhook.mock.calls[1]?.[1].data.newDescription).toBe(description);
});

it("separates tasks and preserves a null baseline and an explicit clear", async () => {
  const { save, project, task, user } = await fixture();
  const [second] = await db
    .insert(schema.taskTable)
    .values({
      projectId: project.id,
      number: 2,
      title: "Second",
    })
    .returning();
  await save("intermediate");
  for (const description of ["temp", "finished"]) {
    await updateTaskDescription({
      id: second!.id,
      description,
      currentUserId: user.id,
    });
  }
  await save("");
  await makeDue();
  await deliverDescriptionNotifications();
  expect(post.webhook).toHaveBeenCalledTimes(2);
  const changes = new Map(
    post.webhook.mock.calls.map(([, body]) => [body.task.id, body.data]),
  );
  expect(changes.get(task.id)).toEqual({
    oldDescription: "Original",
    newDescription: "",
  });
  expect(changes.get(second!.id)).toEqual({
    oldDescription: null,
    newDescription: "finished",
  });
});

it("refreshes another board immediately and sends the last committed concurrent edit", async () => {
  const { task, project, workspace, save, other, user } = await fixture();
  const send = vi.fn();
  const connection = addConnection(
    project.id,
    { send } as never,
    other.id,
    "another-client",
    workspace.id,
  );
  try {
    await Promise.all([save("Alpha", user.id), save("Beta", other.id)]);
    await vi.waitFor(() => expect(send).toHaveBeenCalled());
    expect(JSON.parse(send.mock.calls[0]![0])).toEqual({
      type: "TASK_UPDATED",
      projectId: project.id,
      taskId: task.id,
    });
    expect(post.webhook).not.toHaveBeenCalled();
    const saved = await db.query.taskTable.findFirst();
    await makeDue();
    await deliverDescriptionNotifications();
    expect(post.webhook).toHaveBeenCalledOnce();
    expect(post.webhook.mock.calls[0]?.[1]).toMatchObject({
      actor: { id: saved?.description === "Alpha" ? user.id : other.id },
      data: { oldDescription: "Original", newDescription: saved?.description },
    });
  } finally {
    removeConnection(project.id, connection);
  }
});

it("preserves a new edit while the previous delivery is in flight", async () => {
  const { save } = await fixture();
  await save("First");
  await makeDue();
  const started = Promise.withResolvers<void>();
  const finish = Promise.withResolvers<void>();
  post.webhook.mockImplementationOnce(() => {
    started.resolve();
    return finish.promise;
  });
  const sending = deliverDescriptionNotifications();
  try {
    await Promise.race([started.promise, sending]);
    expect(post.webhook).toHaveBeenCalledOnce();
    await save("Next");
  } finally {
    finish.resolve();
    await sending;
  }
  await makeDue();
  await deliverDescriptionNotifications();
  expect(post.webhook.mock.calls[1]?.[1].data).toEqual({
    oldDescription: "First",
    newDescription: "Next",
  });
});

it("drops a pending edit even if the task moves away and back", async () => {
  const { task, project, workspace, user, save } = await fixture();
  const other = await createProjectFixture({ workspaceId: workspace.id });
  await save("Old project");
  for (const destinationProjectId of [other.project.id, project.id]) {
    await moveTask({
      taskId: task.id,
      currentUserId: user.id,
      destinationProjectId,
    });
  }
  await makeDue();
  await deliverDescriptionNotifications();
  expect(post.webhook).not.toHaveBeenCalled();
  await save("New edit");
  expect(await db.select().from(pending)).toHaveLength(1);
  await db.delete(schema.taskTable).where(eq(schema.taskTable.id, task.id));
  expect(await db.select().from(pending)).toHaveLength(0);
});

it.each([
  ["inactive", { isActive: false }],
  [
    "unsubscribed",
    {
      config: JSON.stringify({
        webhookUrl,
        events: { taskDescriptionChanged: false },
      }),
    },
  ],
  [
    "reconnected",
    {
      config: JSON.stringify({
        webhookUrl: "https://outgoing.example.test/other",
        events,
      }),
    },
  ],
  ["invalid", { config: "not-json" }],
] as const)(
  "skips a previously subscribed destination that is now %s",
  async (_, update) => {
    const { save } = await fixture();
    await save("Pending");
    await db.update(schema.integrationTable).set(update);
    await makeDue();
    await deliverDescriptionNotifications();
    expect(post.webhook).not.toHaveBeenCalled();
    expect(await db.select().from(pending)).toHaveLength(0);
  },
);

it("does not send an edit to a newly enabled webhook or forward silent provider writes", async () => {
  const { save } = await fixture();
  await db.update(schema.integrationTable).set({ isActive: false });
  await save("Disabled");
  await db.update(schema.integrationTable).set({ isActive: true });
  expect(await db.select().from(pending)).toHaveLength(0);
  await save("Local edit");
  await db
    .update(schema.taskTable)
    .set({ description: "From an issue tracker" });
  await makeDue();
  await deliverDescriptionNotifications();
  expect(post.webhook).not.toHaveBeenCalled();
});

it.each([
  [
    "the provider is disabled",
    () =>
      db
        .insert(schema.instanceSettingsTable)
        .values({ disabledIntegrations: ["generic-webhook"] }),
  ],
  [
    "the workspace is archived",
    () => db.update(schema.workspaceTable).set({ archivedAt: new Date() }),
  ],
  [
    "the project changes workspaces",
    async () => {
      const { workspace } = await createWorkspaceMember();
      await db.update(schema.projectTable).set({ workspaceId: workspace.id });
    },
  ],
] as const)("cancels the notification if %s", async (_, change) => {
  const { save } = await fixture();
  await save("Private");
  await change();
  await makeDue();
  await deliverDescriptionNotifications();
  expect(post.webhook).not.toHaveBeenCalled();
  expect(await db.select().from(pending)).toHaveLength(0);
});

it("retries failed destinations independently without logging raw failures", async () => {
  const { save } = await fixture(plugins.map(({ type }) => type));
  const log = vi.spyOn(console, "error").mockImplementation(() => {});
  const failed = [post.webhook, post.discord, post.telegram, post.mattermost];
  for (const send of failed)
    send.mockRejectedValueOnce(new Error("private-token"));
  await save("Retry me");
  await makeDue();
  await deliverDescriptionNotifications();
  await deliverDescriptionNotifications();
  for (const send of failed) expect(send).toHaveBeenCalledOnce();
  expect(await db.select().from(pending)).toHaveLength(4);
  await makeDue();
  await deliverDescriptionNotifications();
  for (const send of failed) expect(send).toHaveBeenCalledTimes(2);
  expect(post.slack).toHaveBeenCalledOnce();
  expect(await db.select().from(pending)).toHaveLength(0);
  expect(inspect(log.mock.calls, { depth: null })).not.toContain(
    "private-token",
  );
});

it("reports a failed claim by operation and SQLSTATE without exposing the query", async () => {
  const log = vi.spyOn(console, "error").mockImplementation(() => {});
  const claim = vi.spyOn(notificationClaims, "claimDescriptionNotifications");
  claim.mockRejectedValueOnce(
    new Error("SQL parameters: a private task", {
      cause: Object.assign(new Error("private driver message"), {
        code: "40001",
      }),
    }),
  );
  try {
    expect(await deliverDescriptionNotifications()).toEqual({ degraded: true });
    expect(log).toHaveBeenCalledWith(
      "Description notification database failure",
      { phase: "claim", code: "40001" },
    );
    expect(inspect(log.mock.calls, { depth: null })).not.toContain("private");
  } finally {
    claim.mockRestore();
    log.mockRestore();
  }
});

it("reports safe handler diagnostics and marks the check degraded until recovery", async () => {
  const { save } = await fixture(["slack", "mattermost"]);
  const log = vi.spyOn(console, "error").mockImplementation(() => {});
  post.slack.mockRejectedValueOnce(new OutboundRequestError("http", 429));
  post.mattermost.mockRejectedValueOnce(new Error("secret destination URL"));
  await save("Private body");
  await makeDue();
  expect(await deliverDescriptionNotifications()).toEqual({ degraded: true });
  expect(log).toHaveBeenCalledWith(
    "Description notification failed",
    expect.objectContaining({
      integrationId: expect.any(String),
      attempts: 1,
      provider: "slack",
      error: "Outbound request failed: http (HTTP 429)",
    }),
  );
  expect(inspect(log.mock.calls, { depth: null })).not.toMatch(
    /secret destination URL|Private body|https:/,
  );
  await makeDue();
  expect(await deliverDescriptionNotifications()).toEqual({ degraded: false });
});

it("retires a persistently failing notification after the third attempt", async () => {
  const { save } = await fixture();
  vi.spyOn(console, "error").mockImplementation(() => {});
  await save("New description");
  for (let attempt = 1; attempt <= 3; attempt++) {
    post.webhook.mockRejectedValueOnce(new Error("offline"));
    await makeDue();
    await deliverDescriptionNotifications();
    expect(post.webhook).toHaveBeenCalledTimes(attempt);
  }
  expect(await db.select().from(pending)).toHaveLength(0);
});

it("reclaims an interrupted worker's delivery after its lease expires", async () => {
  const { save } = await fixture();
  await save("Ready");
  await makeDue();
  expect(await notificationClaims.claimDescriptionNotifications()).toHaveLength(
    1,
  );
  await deliverDescriptionNotifications();
  expect(post.webhook).not.toHaveBeenCalled();
  await makeDue();
  await deliverDescriptionNotifications();
  expect(post.webhook).toHaveBeenCalledOnce();
  expect(post.webhook.mock.calls[0]?.[1].data.newDescription).toBe("Ready");
});

it("resumes pending work after scheduler shutdown without Redis", async () => {
  const { save } = await fixture();
  await save("Saved before shutdown");
  await drainEventWork();
  vi.useFakeTimers({ now: new Date("2026-04-04T00:00:04Z") });
  try {
    initializeScheduler();
    shutdownScheduler();
    await makeDue();
    await vi.advanceTimersByTimeAsync(2_000);
    await drainEventWork();
    expect(post.webhook).not.toHaveBeenCalled();
    initializeScheduler();
    await vi.advanceTimersByTimeAsync(2_000);
    await drainEventWork();
    expect(post.webhook).toHaveBeenCalledOnce();
    expect(post.webhook.mock.calls[0]?.[1].data.newDescription).toBe(
      "Saved before shutdown",
    );
  } finally {
    shutdownScheduler();
    vi.useRealTimers();
  }
});
