import * as email from "@kaneo/email";
import { eq } from "drizzle-orm";
import {
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vite-plus/test";
import "../../apps/api/src/notification";
import createComment from "../../apps/api/src/activity/controllers/create-comment";
import db, { schema } from "../../apps/api/src/database";
import { deliverNotification } from "../../apps/api/src/notification-preferences/delivery";
import { encryptSecret } from "../../apps/api/src/notification-preferences/secrets";
import { drainEventWork } from "../../apps/api/src/events/pending";
import updateTaskAssignee from "../../apps/api/src/task/controllers/update-task-assignee";
import updateTaskStatus from "../../apps/api/src/task/controllers/update-task-status";
import { sendOutboundRequest } from "../../apps/api/src/utils/outbound-request";
import { resetTestDatabase } from "./helpers/database";
import {
  insertFixture,
  createProjectFixture,
  createWorkspaceMember,
} from "./helpers/fixtures";

vi.mock("@kaneo/email", async (original) => ({
  ...(await original<object>()),
  sendNotificationEmail: vi.fn(async () => ({ success: true })),
}));

vi.mock("../../apps/api/src/utils/outbound-request", async (original) => ({
  ...(await original<object>()),
  sendOutboundRequest: vi.fn(async () => new Response(null, { status: 200 })),
}));

vi.mock("../../apps/api/src/events", async (original) => {
  const events = await original<typeof import("../../apps/api/src/events")>();
  return {
    ...events,
    // Delivery assertions and the next test's TRUNCATE must wait for every
    // subscriber, including work that continues after the mocked HTTP send.
    publishEvent: (...args: Parameters<typeof events.publishEvent>) =>
      events.publishEvent(args[0], args[1], { waitForHandlers: true }),
  };
});

afterEach(() => vi.unstubAllEnvs());
beforeEach(async () => {
  vi.stubEnv("NOTIFICATION_SECRET_ENCRYPTION_KEY", "notification-test-key");
  await resetTestDatabase();
  vi.clearAllMocks();
});
async function fixture(separateAssignee = false) {
  const actor = await createWorkspaceMember();
  const recipient = await createWorkspaceMember();
  await db.insert(schema.workspaceUserTable).values({
    workspaceId: actor.workspace.id,
    userId: recipient.user.id,
    joinedAt: new Date(),
  });
  const assignee = separateAssignee ? await createWorkspaceMember() : recipient;
  if (separateAssignee) {
    await db.insert(schema.workspaceUserTable).values({
      workspaceId: actor.workspace.id,
      userId: assignee.user.id,
      joinedAt: new Date(),
    });
  }
  const { project } = await createProjectFixture({
    workspaceId: actor.workspace.id,
  });
  const task = await insertFixture(schema.taskTable, {
    projectId: project.id,
    title: "Notified task",
    userId: assignee.user.id,
    status: "to-do",
  });
  await db.insert(schema.userNotificationPreferenceTable).values({
    userId: recipient.user.id,
    emailEnabled: true,
    gotifyEnabled: true,
    gotifyServerUrl: "https://gotify.example",
    gotifyToken: encryptSecret("gotify-test-token"),
    taskCommentEnabled: true,
    taskStatusChangeEnabled: true,
  });
  await db.insert(schema.userNotificationWorkspaceRuleTable).values({
    userId: recipient.user.id,
    workspaceId: actor.workspace.id,
    isActive: true,
    emailEnabled: true,
    projectMode: "all",
    gotifyEnabled: true,
  });
  const send = vi.mocked(email.sendNotificationEmail);
  return { actor, recipient, assignee, task, send };
}
it.each([
  [{ taskTitle: "Launch" }, 119, "Launch is due in 1 hour, 59 minutes"],
  [{}, 119, "A task is due in 1 hour, 59 minutes."],
  [{}, 0, "A task is due soon."],
] as const)(
  "delivers reminder %j with %i minutes to email and the webhook",
  async (fields, leadTimeMinutes, message) => {
    const { recipient, task, send } = await fixture();
    const webhookUrl = "https://hooks.example/notification";
    await db
      .update(schema.userNotificationPreferenceTable)
      .set({ webhookEnabled: true, webhookUrl });
    await db
      .update(schema.userNotificationWorkspaceRuleTable)
      .set({ webhookEnabled: true });
    const eventData = { ...fields, leadTimeMinutes };
    const notification = await insertFixture(schema.notificationTable, {
      userId: recipient.user.id,
      resourceId: task.id,
      resourceType: "task",
      type: "due_date_reminder",
      eventData,
    });
    await deliverNotification(notification.id);
    expect(send).toHaveBeenCalledExactlyOnceWith(
      recipient.user.email,
      expect.any(String),
      expect.objectContaining({ message }),
    );
    const request = vi
      .mocked(sendOutboundRequest)
      .mock.calls.find(([url]) => url === webhookUrl);
    expect(JSON.parse(String(request?.[1].body)).notification).toMatchObject({
      content: message,
      eventData,
    });
  },
);

it("notifies only the teammate when a self-assigned task is passed on", async () => {
  const { actor, task, recipient } = await fixture();
  const assign = (userId: string) =>
    updateTaskAssignee({
      id: task.id,
      change: { single: userId },
      currentUserId: actor.user.id,
    });

  await assign(actor.user.id);
  expect(await db.query.notificationTable.findMany()).toEqual([]);
  await assign(recipient.user.id);
  await drainEventWork();
  expect(await db.query.notificationTable.findMany()).toMatchObject([
    {
      userId: recipient.user.id,
      type: "task_assignee_changed",
      resourceId: task.id,
      resourceType: "task",
    },
  ]);
});

describe("status, comment and mention delivery", () => {
  it("delivers unnamed mentions in the recipient's saved language", async () => {
    const { actor, recipient, task, send } = await fixture(true);
    await db
      .update(schema.userTable)
      .set({ name: "" })
      .where(eq(schema.userTable.id, actor.user.id));
    await db
      .update(schema.userTable)
      .set({ locale: "de-DE" })
      .where(eq(schema.userTable.id, recipient.user.id));

    await createComment(
      task.id,
      actor.user.id,
      `<kaneo-mention id="${recipient.user.id}">Recipient</kaneo-mention>`,
    );

    await vi.waitFor(() =>
      expect(send).toHaveBeenCalledExactlyOnceWith(
        recipient.user.email,
        "Jemand hat dich erwähnt",
        expect.objectContaining({
          title: "Jemand hat dich erwähnt",
          message: "Jemand hat dich in „Notified task“ erwähnt",
          locale: "de-DE",
        }),
      ),
    );
    await vi.waitFor(() =>
      expect(sendOutboundRequest).toHaveBeenCalledTimes(1),
    );
    const request = vi.mocked(sendOutboundRequest).mock.lastCall;
    expect(JSON.parse(String(request?.[1].body))).toMatchObject({
      title: "Jemand hat dich erwähnt",
      message: "Jemand hat dich in „Notified task“ erwähnt",
    });
  });

  it.each(["status", "comment", "mention"] as const)(
    "delivers %s notifications through the event, email and Gotify paths",
    async (kind) => {
      const { actor, recipient, assignee, task, send } = await fixture(
        kind === "mention",
      );
      if (kind === "status") {
        await updateTaskStatus({
          id: task.id,
          status: "in-progress",
          currentUserId: actor.user.id,
        });
      } else {
        await createComment(
          task.id,
          actor.user.id,
          kind === "mention"
            ? `<kaneo-mention id="${recipient.user.id}" label="Recipient"></kaneo-mention> please review`
            : "Please review",
        );
      }
      await vi.waitFor(() =>
        expect(send).toHaveBeenCalledExactlyOnceWith(
          recipient.user.email,
          expect.any(String),
          expect.objectContaining({
            breadcrumb: expect.stringContaining(" / "),
            settingsUrl: expect.stringContaining(
              "/dashboard/settings/account/notifications",
            ),
            task: expect.objectContaining({
              title: task.title,
              ticket: expect.stringMatching(/-\d+$/),
            }),
          }),
        ),
      );
      await vi.waitFor(() =>
        expect(sendOutboundRequest).toHaveBeenCalledExactlyOnceWith(
          expect.stringContaining("https://gotify.example/message"),
          expect.any(Object),
          expect.any(Object),
        ),
      );
      const notifications = await db.select().from(schema.notificationTable);
      expect(notifications).toHaveLength(kind === "mention" ? 2 : 1);
      expect(notifications).toEqual(
        expect.arrayContaining([
          expect.objectContaining({
            userId: recipient.user.id,
            type: kind === "status" ? "task_status_changed" : `task_${kind}`,
          }),
        ]),
      );
      if (kind === "mention") {
        expect(notifications).toEqual(
          expect.arrayContaining([
            expect.objectContaining({
              userId: assignee.user.id,
              type: "task_comment",
            }),
          ]),
        );
      }
    },
  );
  it("suppresses an assignee's own status changes, comments and mentions", async () => {
    const { recipient, task, send } = await fixture();
    await updateTaskStatus({
      id: task.id,
      status: "in-progress",
      currentUserId: recipient.user.id,
    });
    await createComment(task.id, recipient.user.id, "My own comment");
    await createComment(
      task.id,
      recipient.user.id,
      `<kaneo-mention id="${recipient.user.id}">Me</kaneo-mention>`,
    );
    expect(await db.select().from(schema.notificationTable)).toEqual([]);
    expect(send).not.toHaveBeenCalled();
    expect(sendOutboundRequest).not.toHaveBeenCalled();
  });
});
