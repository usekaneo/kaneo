import {
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vite-plus/test";
import db, { schema } from "../../apps/api/src/database";
import { taskReminderSentTable } from "../../apps/api/src/database/schema";
import { persistNotification as createNotification } from "../../apps/api/src/notification/controllers/create-notification";
import { sendDueDateReminder } from "../../apps/api/src/plugins/generic-webhook/events";
import { checkDueDateReminders } from "../../apps/api/src/scheduler/due-date-reminders";
import { reminderDueCondition } from "../../apps/api/src/scheduler/reminder-due-condition";
import { checkProjectWebhookReminders } from "../../apps/api/src/scheduler/project-webhook-reminders";
import { dueDateExpiration } from "../../apps/api/src/task/due-date-expiration";
import { resetTestDatabase } from "./helpers/database";
import {
  createProjectFixture,
  createWorkspaceMember,
} from "./helpers/fixtures";

vi.mock(
  "../../apps/api/src/notification/controllers/create-notification",
  () => ({
    persistNotification: vi
      .fn()
      .mockResolvedValue({ id: "synthetic-notification" }),
    dispatchNotification: vi.fn().mockResolvedValue(undefined),
  }),
);
vi.mock("../../apps/api/src/plugins/generic-webhook/events", () => ({
  sendDueDateReminder: vi.fn().mockResolvedValue(true),
}));

async function seedReminder({
  dueDate = "2026-09-23T00:00:00.000Z",
  dueDateTimeZone,
  createdAt = "2026-09-20T00:00:00.000Z",
  integrationCreatedAt = "2026-09-20T00:00:00.000Z",
  leadTimeMinutes = 14 * 60,
  completed = false,
  enabled = true,
}: {
  dueDate?: string;
  dueDateTimeZone?: string;
  createdAt?: string;
  integrationCreatedAt?: string;
  leadTimeMinutes?: number | null;
  completed?: boolean;
  enabled?: boolean;
} = {}) {
  const { user, workspace } = await createWorkspaceMember();
  const { project, columns } = await createProjectFixture({
    workspaceId: workspace.id,
  });
  const column = completed ? columns.done : columns.todo;
  const [task] = await db
    .insert(schema.taskTable)
    .values({
      title: "Due all day",
      projectId: project.id,
      userId: user.id,
      columnId: column.id,
      status: column.slug,
      number: 1,
      dueDate: new Date(dueDate),
      dueDateTimeZone,
      createdAt: new Date(createdAt),
    })
    .returning();

  if (leadTimeMinutes !== null) {
    await db.insert(schema.userNotificationPreferenceTable).values({
      userId: user.id,
      dueDateReminderLeadTimeMinutes: leadTimeMinutes,
      dueDateReminderEnabled: enabled,
    });
  }
  await db.insert(schema.integrationTable).values({
    projectId: project.id,
    type: "generic-webhook",
    createdAt: new Date(integrationCreatedAt),
    config: JSON.stringify({
      url: "https://example.com/reminders",
      events: { dueDateReminder: enabled },
      ...(leadTimeMinutes === null
        ? {}
        : { dueDateReminderLeadTimeMinutes: leadTimeMinutes }),
    }),
  });
  return task;
}

async function checkAllReminders() {
  await checkDueDateReminders();
  await checkProjectWebhookReminders();
}

function expectNoDelivery() {
  expect(createNotification).not.toHaveBeenCalled();
  expect(sendDueDateReminder).not.toHaveBeenCalled();
}

describe("API integration: date-only reminders", () => {
  beforeEach(async () => {
    vi.clearAllMocks();
    await resetTestDatabase();
    vi.useFakeTimers({ toFake: ["Date"] });
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it.each([
    ["America/New_York", "2026-03-08T05:00:00Z", "2026-03-09T04:00:00Z"],
    ["America/New_York", "2026-11-01T04:00:00Z", "2026-11-02T05:00:00Z"],
    ["Europe/Berlin", "2026-03-28T23:00:00Z", "2026-03-29T22:00:00Z"],
    ["Europe/Berlin", "2026-10-24T22:00:00Z", "2026-10-25T23:00:00Z"],
    ["Asia/Bangkok", "2026-04-05T17:00:00Z", "2026-04-06T17:00:00Z"],
    ["Asia/Bangkok", "2026-04-06T08:00:00Z", "2026-04-06T17:00:00Z"],
    ["America/Havana", "2026-10-31T12:00:00Z", "2026-11-01T04:00:00Z"],
    ["America/Santiago", "2026-09-06T04:00:00Z", "2026-09-07T03:00:00Z"],
    [undefined, "2026-04-06T08:00:00Z", "2026-04-07T08:00:00Z"],
  ])(
    "expires a %s task dated %s at %s",
    async (dueDateTimeZone, dueDate, end) => {
      const task = await seedReminder({
        dueDate,
        dueDateTimeZone,
        createdAt: "2026-01-01T00:00:00Z",
        integrationCreatedAt: "2026-01-01T00:00:00Z",
        leadTimeMinutes: 60,
      });
      const expires = Date.parse(end);
      vi.setSystemTime(expires - 3_600_001);
      await checkAllReminders();
      expectNoDelivery();
      vi.setSystemTime(expires - 3_600_000);
      await checkAllReminders();
      expect(createNotification).toHaveBeenCalledExactlyOnceWith(
        expect.objectContaining({
          type: "due_date_reminder",
          eventData: expect.objectContaining({ leadTimeMinutes: 60 }),
        }),
        expect.any(Object),
      );
      expect(sendDueDateReminder).toHaveBeenCalledExactlyOnceWith(
        expect.any(Object),
        task.id,
        task.projectId,
        60,
        task.dueDate,
        dueDateTimeZone ?? null,
      );
      vi.clearAllMocks();
      vi.setSystemTime(expires - 1);
      await checkAllReminders();
      expectNoDelivery();
      vi.setSystemTime(expires);
      await checkAllReminders();
      await checkAllReminders();
      expect(createNotification).toHaveBeenCalledExactlyOnceWith(
        expect.objectContaining({ type: "task_overdue", resourceId: task.id }),
        expect.any(Object),
      );
      expect(sendDueDateReminder).not.toHaveBeenCalled();
    },
  );

  it.each([
    ["America/Edmonton", "2026-11-01T20:00:00Z"],
    ["Africa/Casablanca", "2026-12-31T23:59:59Z"],
  ])(
    "uses the API's timezone data for %s when selecting short reminders",
    async (zone, dueDate) => {
      // Older and newer timezone releases disagree about these dates.
      const expires = dueDateExpiration(new Date(dueDate), zone);
      await seedReminder({
        dueDate,
        dueDateTimeZone: zone,
        createdAt: "2026-01-01T00:00:00Z",
        integrationCreatedAt: "2026-01-01T00:00:00Z",
        leadTimeMinutes: 5,
      });
      vi.setSystemTime(expires.getTime() - 300_000);
      await checkAllReminders();
      expect(createNotification).toHaveBeenCalledExactlyOnceWith(
        expect.objectContaining({ type: "due_date_reminder" }),
        expect.any(Object),
      );
      expect(sendDueDateReminder).toHaveBeenCalledTimes(1);
    },
  );

  it.each([undefined, "UTC"])(
    "filters out unready, expired and late-created %s rows in SQL",
    async (dueDateTimeZone) => {
      const now = new Date("2026-09-23T23:00:00Z");
      const ready = await seedReminder({
        dueDateTimeZone,
        createdAt: now.toISOString(),
      });
      await seedReminder({
        dueDateTimeZone,
        createdAt: "2026-09-23T23:00:00.001Z",
      });
      await seedReminder({ dueDateTimeZone, dueDate: "2026-09-24T00:00:00Z" });
      await seedReminder({ dueDateTimeZone, dueDate: "2026-09-22T00:00:00Z" });
      const candidates = async (created?: Date) =>
        db
          .select({ id: schema.taskTable.id })
          .from(schema.taskTable)
          .where(
            await reminderDueCondition(
              now,
              60,
              created
                ? { createdAt: created, projectId: ready.projectId }
                : undefined,
            ),
          );
      expect(await candidates()).toEqual([{ id: ready.id }]);
      expect(await candidates(now)).toEqual([{ id: ready.id }]);
      expect(await candidates(new Date(now.getTime() + 1))).toEqual([]);
    },
  );

  it("uses the local midnight deadline for task and integration creation cutoffs", async () => {
    await seedReminder({
      dueDate: "2026-03-08T05:00:00Z",
      dueDateTimeZone: "America/New_York",
      createdAt: "2026-03-09T03:00:00Z",
      integrationCreatedAt: "2026-03-09T03:00:00.001Z",
      leadTimeMinutes: 60,
    });
    vi.setSystemTime(new Date("2026-03-09T03:05:00Z"));
    await checkAllReminders();
    expect(createNotification).toHaveBeenCalledTimes(1);
    expect(sendDueDateReminder).not.toHaveBeenCalled();
  });

  it.each([
    [
      "2026-09-23T00:00:00.000Z",
      "2026-09-22T10:00:00.000Z",
      "2026-09-23T10:00:00.000Z",
    ],
    [
      "2026-09-23T00:00:00+02:00",
      "2026-09-22T10:00:00+02:00",
      "2026-09-23T10:00:00+02:00",
    ],
    [
      "2026-09-23T00:00:00-07:00",
      "2026-09-22T10:00:00-07:00",
      "2026-09-23T10:00:00-07:00",
    ],
  ])(
    "sends fourteen-hour reminders on the due day for %s",
    async (dueDate, early, expected) => {
      const task = await seedReminder({ dueDate });
      vi.setSystemTime(new Date(early));
      await checkAllReminders();
      expectNoDelivery();
      expect(await db.select().from(taskReminderSentTable)).toHaveLength(0);

      vi.setSystemTime(new Date(expected));
      await checkAllReminders();
      expect(createNotification).toHaveBeenCalledExactlyOnceWith(
        expect.objectContaining({
          type: "due_date_reminder",
          resourceId: task.id,
          eventData: expect.objectContaining({
            dueDate: task.dueDate?.toISOString(),
            leadTimeMinutes: 840,
          }),
        }),
        expect.any(Object),
      );
      expect(sendDueDateReminder).toHaveBeenCalledExactlyOnceWith(
        expect.any(Object),
        task.id,
        task.projectId,
        840,
        task.dueDate,
        null,
      );

      vi.setSystemTime(new Date(new Date(expected).getTime() + 5 * 60 * 1000));
      await checkAllReminders();
      expect(createNotification).toHaveBeenCalledTimes(1);
      expect(sendDueDateReminder).toHaveBeenCalledTimes(1);
    },
  );

  it("does not mark a task overdue until the due day ends", async () => {
    const task = await seedReminder({ leadTimeMinutes: 5 });
    for (const now of ["2026-09-23T00:00:00Z", "2026-09-23T23:54:59.999Z"]) {
      vi.setSystemTime(new Date(now));
      await checkDueDateReminders();
      expectNoDelivery();
    }
    vi.setSystemTime(new Date("2026-09-23T23:59:59.999Z"));
    await checkDueDateReminders();
    expect(createNotification).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({ type: "due_date_reminder" }),
      expect.any(Object),
    );
    vi.clearAllMocks();
    vi.setSystemTime(new Date("2026-09-24T00:00:00Z"));
    await checkDueDateReminders();
    expect(createNotification).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({
        type: "task_overdue",
        resourceId: task.id,
      }),
      expect.any(Object),
    );
  });

  it("uses expiration for the default one-day lead time without preferences", async () => {
    await seedReminder({ leadTimeMinutes: null });
    vi.setSystemTime(new Date("2026-09-22T00:00:00Z"));
    await checkAllReminders();
    expectNoDelivery();
    vi.setSystemTime(new Date("2026-09-23T00:00:00Z"));
    await checkAllReminders();
    expect(createNotification).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({ type: "due_date_reminder" }),
      expect.any(Object),
    );
    expect(sendDueDateReminder).toHaveBeenCalledTimes(1);
  });

  it.each([
    ["2026-09-23T09:59:59.999Z", 0],
    ["2026-09-23T10:10:00.000Z", 1],
    ["2026-09-23T10:10:00.001Z", 1],
    ["2026-09-23T23:59:59.999Z", 1],
  ])("respects the delivery window at %s", async (now, count) => {
    await seedReminder();
    vi.setSystemTime(new Date(now));
    await checkAllReminders();
    expect(createNotification).toHaveBeenCalledTimes(count);
    expect(sendDueDateReminder).toHaveBeenCalledTimes(count);
  });

  it("catches up after downtime once, reporting the actual time left", async () => {
    const task = await seedReminder();
    vi.setSystemTime(new Date("2026-09-23T14:00:00Z"));
    await Promise.all([checkAllReminders(), checkAllReminders()]);
    await checkAllReminders();
    expect(createNotification).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({
        type: "due_date_reminder",
        eventData: expect.objectContaining({ leadTimeMinutes: 600 }),
      }),
      expect.any(Object),
    );
    expect(sendDueDateReminder).toHaveBeenCalledExactlyOnceWith(
      expect.any(Object),
      task.id,
      task.projectId,
      600,
      task.dueDate,
      null,
    );
    expect(await db.select().from(taskReminderSentTable)).toHaveLength(2);
  });

  it("does not backfill a webhook created after the reminder was due", async () => {
    await seedReminder({ integrationCreatedAt: "2026-09-23T10:00:00.001Z" });
    vi.setSystemTime(new Date("2026-09-23T14:00:00.000Z"));
    await checkAllReminders();
    expect(createNotification).toHaveBeenCalledTimes(1);
    expect(sendDueDateReminder).not.toHaveBeenCalled();
  });

  it("only sends the overdue alert when both reminders were missed", async () => {
    await seedReminder();
    vi.setSystemTime(new Date("2026-09-24T05:00:00Z"));
    await checkAllReminders();
    await checkAllReminders();
    expect(createNotification).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({ type: "task_overdue" }),
      expect.any(Object),
    );
    expect(sendDueDateReminder).not.toHaveBeenCalled();
  });

  it.each([
    ["2026-09-23T10:00:00.001Z", "2026-09-23T11:00:00Z"],
    ["2026-09-24T00:00:00.001Z", "2026-09-24T01:00:00Z"],
    ["2026-09-20T00:00:00.000Z", "2026-09-25T00:00:00.001Z"],
  ])(
    "ignores reminders predating task creation or outside the catch-up period (%s, %s)",
    async (createdAt, now) => {
      await seedReminder({ createdAt });
      vi.setSystemTime(new Date(now));
      await checkAllReminders();
      expectNoDelivery();
      expect(await db.select().from(taskReminderSentTable)).toHaveLength(0);
    },
  );

  it("limits the catch-up period even for a long lead time", async () => {
    await seedReminder({ leadTimeMinutes: 48 * 60 });
    vi.setSystemTime(new Date("2026-09-23T00:00:00.001Z"));
    await checkAllReminders();
    expectNoDelivery();
  });

  it.each([{ completed: true }, { enabled: false }])(
    "skips reminders when %j",
    async (options) => {
      await seedReminder(options);
      for (const now of ["2026-09-23T10:00:00Z", "2026-09-24T00:00:00Z"]) {
        vi.setSystemTime(new Date(now));
        await checkAllReminders();
      }
      expectNoDelivery();
    },
  );
});
