import { eq } from "drizzle-orm";
import { afterEach, beforeEach, expect, it, vi } from "vite-plus/test";
import db, { schema } from "../../apps/api/src/database";
import { initializeAutomationEvents } from "../../apps/api/src/agent/automation/subscribe";
import { publishEvent, shutdownEventBus } from "../../apps/api/src/events";
import {
  automationFixture,
  automationMember,
} from "./helpers/agent-automation";
import { resetTestDatabase } from "./helpers/database";

beforeEach(async () => {
  await resetTestDatabase();
  vi.stubEnv("KANEO_AGENT_ENABLED", "true");
  vi.stubEnv("OPENROUTER_API_KEY", "fake-key");
  vi.stubEnv("OPENROUTER_MODEL", "openai/gpt-6-luna");
  vi.stubEnv("KANEO_CLOUD", "false");
});
afterEach(async () => {
  vi.unstubAllEnvs();
  await shutdownEventBus();
});

it("records the task creator as the event actor when the task is assigned to someone else", async () => {
  const ctx = await automationFixture({
    trigger: { type: "event", event: "task_created" },
  });
  const { user: assignee } = await automationMember(ctx.workspace.id, "member");
  await db
    .update(schema.userTable)
    .set({ name: "Task Assignee" })
    .where(eq(schema.userTable.id, assignee.id));
  await initializeAutomationEvents();
  await publishEvent(
    "task.created",
    {
      taskId: ctx.task!.id,
      projectId: ctx.project.id,
      currentUserId: ctx.user.id,
      userId: assignee.id,
    },
    { waitForHandlers: true },
  );

  const [event] = await db.select().from(schema.agentAutomationEventTable);
  expect(event?.payload?.actorName).toBe(ctx.user.name);
});

it("stores the original comment rather than the formatted event message", async () => {
  const ctx = await automationFixture({
    trigger: { type: "event", event: "comment_added" },
  });
  await initializeAutomationEvents();
  await publishEvent(
    "comment.created",
    {
      id: "comment-1",
      taskId: ctx.task!.id,
      projectId: ctx.project.id,
      userId: ctx.user.id,
      comment: `**${ctx.user.name}** commented:\n> Check the draft`,
      content: "Check the draft",
    },
    { waitForHandlers: true },
  );

  const [event] = await db.select().from(schema.agentAutomationEventTable);
  expect(event?.payload).toMatchObject({
    actorName: ctx.user.name,
    commentPreview: "Check the draft",
  });
});

it("keeps distinct moves into the same column when subscribers observe the same task revision", async () => {
  const ctx = await automationFixture({
    trigger: { type: "event", event: "task_moved" },
  });
  await initializeAutomationEvents();
  const data = {
    taskId: ctx.task!.id,
    projectId: ctx.project.id,
    oldStatus: "to-do",
    newStatus: "in-review",
  };
  // Both publications describe distinct earlier moves. The persisted task has
  // already reached its latest revision before either subscriber reads it.
  await publishEvent("task.status_changed", data, { waitForHandlers: true });
  await publishEvent("task.status_changed", data, { waitForHandlers: true });
  const events = await db.select().from(schema.agentAutomationEventTable);
  expect(events).toHaveLength(2);
  expect(new Set(events.map((event) => event.dedupeKey)).size).toBe(2);
});

it("preserves explicit move receipt IDs after unrelated task edits", async () => {
  const ctx = await automationFixture({
    trigger: { type: "event", event: "task_moved" },
  });
  await initializeAutomationEvents();
  const data = {
    eventId: "provider:move:42",
    taskId: ctx.task!.id,
    projectId: ctx.project.id,
    oldStatus: "to-do",
    newStatus: "in-review",
  };
  await publishEvent("task.status_changed", data, { waitForHandlers: true });
  await db
    .update(schema.taskTable)
    .set({ title: "An unrelated later edit" })
    .where(eq(schema.taskTable.id, ctx.task!.id));
  await publishEvent("task.status_changed", data, { waitForHandlers: true });
  expect(await db.select().from(schema.agentAutomationEventTable)).toHaveLength(
    1,
  );
});
