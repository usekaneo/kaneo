import { and, eq } from "drizzle-orm";
import {
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vite-plus/test";
import createComment from "../../apps/api/src/activity/controllers/create-comment";
import db, { getDatabase, schema } from "../../apps/api/src/database";
import { taskReminderSentTable } from "../../apps/api/src/database/schema";
import createNotification, {
  persistNotification,
} from "../../apps/api/src/notification/controllers/create-notification";
import getNotifications from "../../apps/api/src/notification/controllers/get-notifications";
import setNotificationRead from "../../apps/api/src/notification/controllers/set-notification-read";

vi.mock("../../apps/api/src/import/destination-fetch", () => ({
  destinationFetch: (input: string, init?: RequestInit) => fetch(input, init),
}));

const { deliverNotification } = await vi.importActual<
  typeof import("../../apps/api/src/notification-preferences/delivery")
>("../../apps/api/src/notification-preferences/delivery");

import { checkDueDateReminders } from "../../apps/api/src/scheduler/due-date-reminders";
import { DUE_DATE_DURATION_MS } from "../../apps/api/src/scheduler/reminder-timing";
import createTask from "../../apps/api/src/task/controllers/create-task";
import { patchTask } from "../../apps/api/src/task/controllers/patch-task";
import updateDescription from "../../apps/api/src/task/controllers/update-task-description";
import { resetTestDatabase } from "./helpers/database";
import {
  insertFixture,
  createProjectFixture,
  createWorkspaceMember,
} from "./helpers/fixtures";

const { publish, sendEmail } = vi.hoisted(() => ({
  publish: vi.fn(),
  sendEmail: vi.fn(async () => undefined),
}));
vi.mock("../../apps/api/src/events", () => ({ publishEvent: publish }));
vi.mock("@kaneo/email", async (original) => ({
  ...(await original<object>()),
  sendNotificationEmail: sendEmail,
}));

vi.mock("../../apps/api/src/notification-preferences/delivery", () => ({
  deliverNotification: vi.fn(async () => undefined),
}));

async function fixture() {
  const actor = await createWorkspaceMember();
  const outsider = await createWorkspaceMember();
  const member = await createWorkspaceMember();
  await db.insert(schema.workspaceUserTable).values({
    workspaceId: actor.workspace.id,
    userId: member.user.id,
    joinedAt: new Date(),
  });
  const { project, columns } = await createProjectFixture({
    workspaceId: actor.workspace.id,
  });
  const task = await insertFixture(schema.taskTable, {
    projectId: project.id,
    columnId: columns.todo.id,
    title: "Private task",
    createdAt: new Date(Date.now() - 2 * DUE_DATE_DURATION_MS),
    userId: member.user.id,
  });
  return { actor, outsider, member, project, task };
}

describe("notification recipient boundaries", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
  });
  beforeEach(async () => {
    await resetTestDatabase();
    vi.clearAllMocks();
  });

  it("filters outsider and nonexistent comment mentions without failing the comment", async () => {
    const { actor, outsider, member, task } = await fixture();
    const content = [member.user.id, outsider.user.id, "nonexistent"]
      .map((id) => `<kaneo-mention id="${id}">name</kaneo-mention>`)
      .join(" ");
    await expect(
      createComment(task.id, actor.user.id, content),
    ).resolves.toHaveProperty("content", content);
    const notifications = await db.select().from(schema.notificationTable);
    expect(notifications).toMatchObject([
      { userId: member.user.id, type: "task_mention" },
    ]);
  });

  it("notifies people mentioned in a new task's description", async () => {
    const { actor, outsider, member, project } = await fixture();
    await db
      .update(schema.projectTable)
      .set({ lastTaskNumber: 1 })
      .where(eq(schema.projectTable.id, project.id));
    const description = [
      member.user.id,
      outsider.user.id,
      actor.user.id,
      "nonexistent",
    ]
      .map((id) => `<kaneo-mention id="${id}">name</kaneo-mention>`)
      .join(" ");
    const task = await createTask({
      projectId: project.id,
      currentUserId: actor.user.id,
      title: "Mentions",
      status: "to-do",
      description,
    });
    const notifications = await db.select().from(schema.notificationTable);
    expect(
      notifications.map(({ userId, type, resourceId }) => ({
        userId,
        type,
        resourceId,
      })),
    ).toEqual([
      { userId: member.user.id, type: "task_mention", resourceId: task.id },
    ]);
  });

  it("notifies only newly mentioned project members on a partial task update", async () => {
    const { actor, member, outsider, task } = await fixture();
    const description = [member.user.id, actor.user.id, outsider.user.id]
      .map((id) => `<kaneo-mention id="${id}">name</kaneo-mention>`)
      .join(" ");
    for (const edit of [
      { description },
      { title: "Edited" },
      { description: description + "!" },
    ]) {
      await patchTask(task.id, actor.workspace.id, actor.user.id, edit);
    }
    expect(await db.select().from(schema.notificationTable)).toEqual([
      expect.objectContaining({ type: "task_mention", userId: member.user.id }),
    ]);
  });

  it("only sends on new, visible mentions and honors disabled comments", async () => {
    const { task, actor, member, outsider } = await fixture();
    const tag = `<kaneo-mention id="${member.user.id}"></kaneo-mention>`;
    const edit = (description: string) =>
      updateDescription({
        id: task.id,
        currentUserId: actor.user.id,
        description,
      });

    await edit("`" + tag + "`");
    expect(await db.select().from(schema.notificationTable)).toHaveLength(0);
    await edit(
      [
        tag,
        tag,
        `<kaneo-mention id="${outsider.user.id}">Other</kaneo-mention>`,
        '<kaneo-mention id="nonexistent">Missing</kaneo-mention>',
      ].join(" "),
    );
    await edit("Updated " + tag);
    expect(await db.select().from(schema.notificationTable)).toMatchObject([
      { userId: member.user.id, type: "task_mention" },
    ]);
    await edit("");
    await db.insert(schema.userNotificationPreferenceTable).values({
      userId: member.user.id,
      taskCommentEnabled: false,
    });
    await edit(tag);
    expect(await db.select().from(schema.notificationTable)).toHaveLength(1);
  });

  it("does not replay mentions after a legacy or oversized description edit", async () => {
    const { task, actor, member } = await fixture();
    const tag = `<kaneo-mention id="${member.user.id}"></kaneo-mention>`;
    const span = `<span data-type="kaneo-mention" data-id="${member.user.id}">@Alex</span>`;
    const edit = (description: string) =>
      updateDescription({
        id: task.id,
        currentUserId: actor.user.id,
        description,
      });

    await db
      .update(schema.taskTable)
      .set({ description: span })
      .where(eq(schema.taskTable.id, task.id));
    await edit(tag);
    await edit("");
    const oversized = "x".repeat(65536) + tag;
    await expect(edit(oversized)).resolves.toHaveProperty(
      "description",
      oversized,
    );
    await edit(tag);
    expect(await db.select().from(schema.notificationTable)).toHaveLength(0);
  });

  it("does not report a failed task save when recipient lookup fails after commit", async () => {
    const { actor, member, task } = await fixture();
    const description = `<kaneo-mention id="${member.user.id}"></kaneo-mention>`;
    const failure = vi
      .spyOn(getDatabase(), "selectDistinct")
      .mockImplementationOnce(() => {
        throw new Error("unavailable");
      });
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    try {
      await expect(
        updateDescription({
          id: task.id,
          currentUserId: actor.user.id,
          description,
        }),
      ).resolves.toHaveProperty("description", description);
      expect(failure).toHaveBeenCalledOnce();
      expect(error).toHaveBeenCalledWith(
        "Failed to look up task mention recipients",
        { taskId: task.id, projectId: task.projectId, error: "Error" },
      );
    } finally {
      error.mockRestore();
      failure.mockRestore();
    }
    const [saved] = await db
      .select()
      .from(schema.taskTable)
      .where(eq(schema.taskTable.id, task.id));
    expect(saved).toMatchObject({ description });
  });

  it("does not notify a stale assignee about comments or due dates", async () => {
    const { actor, member, task } = await fixture();
    await db
      .delete(schema.workspaceUserTable)
      .where(
        and(
          eq(schema.workspaceUserTable.userId, member.user.id),
          eq(schema.workspaceUserTable.workspaceId, actor.workspace.id),
        ),
      );
    await db
      .update(schema.taskTable)
      .set({ dueDate: new Date(Date.now() - DUE_DATE_DURATION_MS - 60_000) })
      .where(eq(schema.taskTable.id, task.id));
    await createComment(task.id, actor.user.id, "Private comment");
    await checkDueDateReminders();
    expect(await db.select().from(schema.notificationTable)).toEqual([]);
    expect(await db.select().from(taskReminderSentTable)).toEqual([]);
    expect(sendEmail).not.toHaveBeenCalled();
  });

  it("keeps reminders working for current assignees", async () => {
    const { member, task } = await fixture();
    await db
      .update(schema.taskTable)
      .set({ dueDate: new Date(Date.now() - DUE_DATE_DURATION_MS - 60_000) })
      .where(eq(schema.taskTable.id, task.id));
    await checkDueDateReminders();
    expect(await getNotifications(member.user.id)).toEqual([
      expect.objectContaining({ type: "task_overdue", resourceId: task.id }),
    ]);
  });

  it("treats foreign, missing and unsupported references identically and never enriches historical forged references", async () => {
    const { outsider, member, task } = await fixture();
    for (const id of [task.id, "missing"]) {
      expect(
        await createNotification({
          userId: outsider.user.id,
          resourceType: "task",
          resourceId: id,
        }),
      ).toBeNull();
      await db.insert(schema.notificationTable).values({
        userId: outsider.user.id,
        resourceType: "task",
        resourceId: id,
        eventData: { taskTitle: "old leaked title" },
      });
    }
    expect(
      await createNotification({
        userId: member.user.id,
        resourceType: "unsupported",
        resourceId: task.id,
      }),
    ).toBeNull();
    expect(await getNotifications(outsider.user.id)).toEqual([]);
    expect(publish).not.toHaveBeenCalled();
    expect(
      await createNotification({
        userId: member.user.id,
        title: "Generic message",
      }),
    ).toHaveProperty("title", "Generic message");
  });

  it("hides historical contents from list, read response and external delivery after removal", async () => {
    const { actor, member, task } = await fixture();
    const notification = await createNotification({
      userId: member.user.id,
      resourceType: "task",
      resourceId: task.id,
      type: "task_comment",
      eventData: { taskTitle: task.title },
    });
    if (!notification) throw new Error("Expected member notification");
    expect(await getNotifications(member.user.id)).toEqual([
      expect.objectContaining({
        id: notification.id,
        eventData: expect.objectContaining({ workspaceId: actor.workspace.id }),
      }),
    ]);
    await db
      .insert(schema.userNotificationPreferenceTable)
      .values({ userId: member.user.id, emailEnabled: true });
    await db.insert(schema.userNotificationWorkspaceRuleTable).values({
      userId: member.user.id,
      workspaceId: actor.workspace.id,
      isActive: true,
      emailEnabled: true,
    });
    await deliverNotification(notification.id);
    expect(sendEmail).toHaveBeenCalledTimes(1);
    await db
      .delete(schema.workspaceUserTable)
      .where(
        and(
          eq(schema.workspaceUserTable.userId, member.user.id),
          eq(schema.workspaceUserTable.workspaceId, actor.workspace.id),
        ),
      );
    expect(await getNotifications(member.user.id)).toEqual([]);
    await expect(
      setNotificationRead(notification.id, member.user.id, true),
    ).rejects.toMatchObject({
      status: 404,
    });
    await deliverNotification(notification.id);
    expect(sendEmail).toHaveBeenCalledTimes(1);
  });

  it.each(["task", "workspace"])(
    "rechecks current %s read permission before creation and personal email/webhook delivery",
    async (resourceType) => {
      const { actor, member, task } = await fixture();
      const role = await insertFixture(schema.workspaceRoleTable, {
        workspaceId: actor.workspace.id,
        role: "limited",
        permission: JSON.stringify({ task: ["read"], workspace: ["read"] }),
      });
      await db
        .update(schema.workspaceUserTable)
        .set({ role: "limited" })
        .where(
          and(
            eq(schema.workspaceUserTable.userId, member.user.id),
            eq(schema.workspaceUserTable.workspaceId, actor.workspace.id),
          ),
        );
      await db.insert(schema.userNotificationPreferenceTable).values({
        userId: member.user.id,
        emailEnabled: true,
        webhookEnabled: true,
        webhookUrl: "http://127.0.0.1/notifications",
      });
      await db.insert(schema.userNotificationWorkspaceRuleTable).values({
        userId: member.user.id,
        workspaceId: actor.workspace.id,
        isActive: true,
        emailEnabled: true,
        webhookEnabled: true,
      });
      vi.stubEnv("KANEO_ALLOW_PRIVATE_WEBHOOK_DESTINATIONS", "true");
      const fetchMock = vi.fn().mockResolvedValue(new Response(null));
      vi.stubGlobal("fetch", fetchMock);
      const input = {
        userId: member.user.id,
        resourceType,
        resourceId: resourceType === "task" ? task.id : actor.workspace.id,
        type: resourceType === "task" ? "task_comment" : "workspace_created",
        eventData: {
          taskTitle: "Private title",
          workspaceName: "Private workspace",
        },
      };
      const notification = await createNotification(input);
      if (!notification) throw new Error("Expected readable notification");
      await deliverNotification(notification.id);
      expect(sendEmail).toHaveBeenCalledTimes(1);
      expect(fetchMock).toHaveBeenCalledTimes(1);

      await db
        .update(schema.workspaceRoleTable)
        .set({ permission: "{}" })
        .where(eq(schema.workspaceRoleTable.id, role.id));
      await deliverNotification(notification.id);
      expect(sendEmail).toHaveBeenCalledTimes(1);
      expect(fetchMock).toHaveBeenCalledTimes(1);
      expect(await createNotification(input)).toBeNull();
      expect(
        await createNotification({ userId: member.user.id, title: "Personal" }),
      ).toHaveProperty("title", "Personal");
    },
  );

  it("uses injected transaction grants for creation, including uncommitted role revocation", async () => {
    const { actor, member, task } = await fixture();
    const role = await insertFixture(schema.workspaceRoleTable, {
      workspaceId: actor.workspace.id,
      role: "limited",
      permission: JSON.stringify({ task: ["read"] }),
    });
    await db
      .update(schema.workspaceUserTable)
      .set({ role: "limited" })
      .where(
        and(
          eq(schema.workspaceUserTable.userId, member.user.id),
          eq(schema.workspaceUserTable.workspaceId, actor.workspace.id),
        ),
      );
    await db.transaction(async (tx) => {
      const input = {
        userId: member.user.id,
        resourceType: "task",
        resourceId: task.id,
      };
      expect(await persistNotification(input, tx)).toHaveProperty(
        "resourceId",
        task.id,
      );
      await tx
        .update(schema.workspaceRoleTable)
        .set({ permission: "{}" })
        .where(eq(schema.workspaceRoleTable.id, role.id));
      expect(await persistNotification(input, tx)).toBeNull();
      expect(
        await persistNotification(
          { userId: member.user.id, title: "Personal" },
          tx,
        ),
      ).toHaveProperty("title", "Personal");
    });
  });

  it("uses bounded non-redirecting requests and safe errors for all external channels", async () => {
    const { actor, member, task } = await fixture();
    const notification = await insertFixture(schema.notificationTable, {
      userId: member.user.id,
      resourceType: "task",
      resourceId: task.id,
      type: "task_comment",
    });
    await db.insert(schema.userNotificationPreferenceTable).values({
      userId: member.user.id,
      ntfyEnabled: true,
      ntfyServerUrl: "http://127.0.0.1",
      ntfyTopic: "topic",
      ntfyToken: "ntfy-secret",
      gotifyEnabled: true,
      gotifyServerUrl: "http://127.0.0.1",
      gotifyToken: "gotify-secret",
      webhookEnabled: true,
      webhookUrl: "http://127.0.0.1/private-url?key=secret",
      webhookSecret: "webhook-secret",
    });
    await db.insert(schema.userNotificationWorkspaceRuleTable).values({
      userId: member.user.id,
      workspaceId: actor.workspace.id,
      ntfyEnabled: true,
      gotifyEnabled: true,
      webhookEnabled: true,
    });
    vi.stubEnv("KANEO_ALLOW_PRIVATE_WEBHOOK_DESTINATIONS", "true");
    const fetchMock = vi
      .fn()
      .mockRejectedValue(
        new Error("gotify-secret ntfy-secret webhook-secret private-url"),
      );
    vi.stubGlobal("fetch", fetchMock);
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    await deliverNotification(notification.id);
    expect(fetchMock).toHaveBeenCalledTimes(3);
    for (const [, options] of fetchMock.mock.calls) {
      expect(options.redirect).toBe("manual");
      expect(options.signal).toBeInstanceOf(AbortSignal);
    }
    expect(log).toHaveBeenCalledTimes(3);
    const logged = JSON.stringify(log.mock.calls);
    for (const secret of [
      "gotify-secret",
      "ntfy-secret",
      "webhook-secret",
      "private-url",
    ])
      expect(logged).not.toContain(secret);
    expect(logged).toContain("network");
  });

  it("sends ntfy titles with non-Latin-1 characters as a valid header", async () => {
    const { actor, member, task } = await fixture();
    const notification = await insertFixture(schema.notificationTable, {
      userId: member.user.id,
      resourceType: "task",
      resourceId: task.id,
      type: "task_comment",
      title: "日本語のタスク",
      content: "body",
    });
    await db.insert(schema.userNotificationPreferenceTable).values({
      userId: member.user.id,
      ntfyEnabled: true,
      ntfyServerUrl: "http://127.0.0.1",
      ntfyTopic: "topic",
    });
    await db.insert(schema.userNotificationWorkspaceRuleTable).values({
      userId: member.user.id,
      workspaceId: actor.workspace.id,
      ntfyEnabled: true,
    });
    vi.stubEnv("KANEO_ALLOW_PRIVATE_WEBHOOK_DESTINATIONS", "true");
    const fetchMock = vi
      .fn<typeof fetch>()
      .mockResolvedValue(new Response(null));
    vi.stubGlobal("fetch", fetchMock);
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    await deliverNotification(notification.id);
    expect(log).not.toHaveBeenCalled();
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const title = new Headers(fetchMock.mock.lastCall?.[1]?.headers).get(
      "Title",
    );
    const [, encoded] = title?.match(/^=\?UTF-8\?B\?(.+)\?=$/) ?? [];
    expect(Buffer.from(encoded ?? "", "base64").toString()).toBe(
      "日本語のタスク",
    );
  });
});
