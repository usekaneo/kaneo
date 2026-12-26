import { beforeAll, beforeEach, expect, it, vi } from "vite-plus/test";
import { plugins, post } from "./helpers/outgoing-webhooks";
import db, { schema } from "../../apps/api/src/database";
import { publishEvent } from "../../apps/api/src/events";
import { drainEventWork } from "../../apps/api/src/events/pending";
import {
  initializeEventSubscriptions,
  registerPlugin,
} from "../../apps/api/src/plugins/registry";
import createTask from "../../apps/api/src/task/controllers/create-task";
import updateTaskDueDate from "../../apps/api/src/task/controllers/update-task-due-date";
import { sendDueDateReminder } from "../../apps/api/src/plugins/generic-webhook/events";
import { resetTestDatabase } from "./helpers/database";
import {
  createProjectFixture,
  createWorkspaceMember,
} from "./helpers/fixtures";
import { addWorkspaceMember } from "./helpers/project-access/add-workspace-member";

beforeAll(() => {
  for (const plugin of plugins) registerPlugin(plugin);
  initializeEventSubscriptions();
});
beforeEach(async () => {
  await resetTestDatabase();
  vi.clearAllMocks();
});

async function fixture() {
  const { workspace, user: creator } = await createWorkspaceMember({
    userName: "Creator",
  });
  const assignee = await addWorkspaceMember(workspace.id);
  const { project } = await createProjectFixture({ workspaceId: workspace.id });
  await db.insert(schema.integrationTable).values(
    plugins.map(({ type }) => ({
      projectId: project.id,
      type,
      isActive: true,
      config: JSON.stringify(
        type === "telegram"
          ? { botToken: "00000000:" + "x".repeat(35), chatId: "test" }
          : {
              webhookUrl: "https://example.com/hooks/kaneo",
              ...(type === "generic-webhook" && {
                events: { taskDueDateChanged: true, dueDateReminder: true },
              }),
            },
      ),
    })),
  );
  return { creator, assignee, projectId: project.id };
}

async function expectActor(actor: { id: string; name: string } | null) {
  await drainEventWork();
  for (const send of Object.values(post)) {
    expect(send).toHaveBeenCalledOnce();
    expect(JSON.stringify(send.mock.calls[0]?.[1])).not.toContain(
      "@example.com",
    );
  }
  // The generic webhook writes its delivery status outside the event handler.
  await vi.waitFor(
    async () => {
      const hook = await db.query.integrationTable.findFirst({
        columns: { config: true },
        where: (table, { eq }) => eq(table.type, "generic-webhook"),
      });
      expect(JSON.parse(hook!.config).health?.lastSuccessAt).toBeDefined();
    },
    { timeout: 5000 },
  );
  expect(post.webhook.mock.calls[0]?.[1].event).toBe("task.created");
  expect(post.webhook.mock.calls[0]?.[1].actor).toEqual(
    actor ?? { id: null, name: null },
  );
  const name = actor?.name ?? "Kaneo";
  expect(post.discord.mock.calls[0]?.[1].embeds[0].footer.text).toBe(
    `Triggered by ${name}`,
  );
  expect(post.slack.mock.calls[0]?.[1].blocks[1].elements[0].text).toBe(
    `Triggered by ${name}`,
  );
  expect(
    post.mattermost.mock.calls[0]?.[1].attachments[0].fields,
  ).toContainEqual(
    expect.objectContaining({ title: "Triggered by", value: name }),
  );
  expect(post.telegram.mock.calls[0]?.[1].text).toContain(
    `<b>Triggered by:</b> ${name}`,
  );
}

it("includes the selected zones on due date edits and reminders", async () => {
  const { projectId, creator } = await fixture();
  const dueDate = new Date("2026-04-05T17:00:00Z");
  const [task] = await db
    .insert(schema.taskTable)
    .values({
      projectId,
      title: "Check itinerary",
      number: 1,
      status: "to-do",
      dueDate,
      dueDateTimeZone: "UTC",
    })
    .returning();
  await updateTaskDueDate({
    id: task!.id,
    currentUserId: creator.id,
    dueDate,
    dueDateTimeZone: "Asia/Bangkok",
  });
  await drainEventWork();
  expect(post.webhook.mock.calls[0]?.[1]).toMatchObject({
    event: "task.due_date_changed",
    actor: { id: creator.id },
    data: { oldDueDateTimeZone: "UTC", newDueDateTimeZone: "Asia/Bangkok" },
  });
  const hook = await db.query.integrationTable.findFirst({
    where: (table, { eq }) => eq(table.type, "generic-webhook"),
  });
  await sendDueDateReminder(
    JSON.parse(hook!.config),
    task!.id,
    projectId,
    60,
    dueDate,
    "Asia/Bangkok",
  );
  expect(post.webhook.mock.calls[1]?.[1]).toMatchObject({
    event: "task.due_date_reminder",
    actor: { id: null, name: null },
    data: {
      dueDate: dueDate.toISOString(),
      dueDateTimeZone: "Asia/Bangkok",
      leadTimeMinutes: 60,
    },
  });
});

it.each([true, false])(
  "attributes task.created to the creator with assigned=%s",
  async (assigned) => {
    const { projectId, creator, assignee } = await fixture();
    const task = await createTask({
      projectId,
      currentUserId: creator.id,
      userId: assigned ? assignee.id : undefined,
      title: "Ship the release",
      status: "to-do",
    });
    expect(task.userId).toBe(assigned ? assignee.id : null);
    await expectActor({ id: creator.id, name: creator.name });
  },
);

it.each([undefined, null, ""])(
  "leaves an imported task unattributed with currentUserId=%s",
  async (currentUserId) => {
    const { projectId, assignee } = await fixture();
    const [task] = await db
      .insert(schema.taskTable)
      .values({
        projectId,
        title: "Imported task",
        number: 1,
        userId: assignee.id,
        status: "planned",
      })
      .returning();
    await publishEvent("task.created", {
      ...task,
      taskId: task!.id,
      actor: assignee.email,
      ...(currentUserId === undefined ? {} : { currentUserId }),
    });
    await expectActor(null);
  },
);
