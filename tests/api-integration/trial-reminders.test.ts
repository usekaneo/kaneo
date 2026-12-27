import { randomUUID } from "node:crypto";
import { eq } from "drizzle-orm";
import {
  afterAll,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vite-plus/test";

const sendTrialReminderEmail = vi.fn().mockResolvedValue({ success: true });

vi.mock("@kaneo/email", () => ({
  isSmtpConfigured: () => true,
  sendTrialReminderEmail: (...args: unknown[]) =>
    sendTrialReminderEmail(...args),
}));

const { default: db, schema } = await import("../../apps/api/src/database");
const { checkTrialReminders } =
  await import("../../apps/api/src/scheduler/trial-reminders");
const { resetTestDatabase } = await import("./helpers/database");
const { createWorkspaceMember } = await import("./helpers/fixtures");

const DAY = 24 * 60 * 60 * 1000;

beforeAll(() => {
  vi.stubEnv("KANEO_CLOUD", "true");
  vi.stubEnv("CREEM_API_KEY", "creem_test_dummy");
  vi.stubEnv("CREEM_WEBHOOK_SECRET", "whsec_dummy");
  vi.stubEnv("SMTP_HOST", "smtp.example.com");
  vi.stubEnv("SMTP_FROM", "kaneo@example.com");
  vi.stubEnv("BILLING_REMINDER_MAX_PER_RUN", "2");
});
afterAll(() => vi.unstubAllEnvs());

async function addWorkspaceOwnedBy(userId: string, trialEndsAt: Date | null) {
  const workspaceId = `workspace-${randomUUID()}`;
  await db.insert(schema.workspaceTable).values({
    id: workspaceId,
    createdAt: new Date(),
    name: "Extra",
    slug: workspaceId,
  });

  await db.insert(schema.workspaceUserTable).values({
    workspaceId,
    userId,
    role: "owner",
    joinedAt: new Date(),
  });
  await db
    .insert(schema.workspaceBillingTable)
    .values({ workspaceId, trialEndsAt });
}

async function seedTrial(
  trialEndsAt: Date | null,
  overrides: Partial<typeof schema.workspaceBillingTable.$inferInsert> = {},
) {
  const { user, workspace } = await createWorkspaceMember({
    role: "owner",
    workspaceName: `WS-${randomUUID().slice(0, 6)}`,
  });

  await db.insert(schema.workspaceBillingTable).values({
    workspaceId: workspace.id,
    trialEndsAt,
    ...overrides,
  });

  return { user, workspace };
}

function recipients() {
  return sendTrialReminderEmail.mock.calls.map((call) => call[0] as string);
}

describe("trial reminder emails", () => {
  const sendsBeforePause: number[] = [];

  beforeEach(async () => {
    await resetTestDatabase();
    sendTrialReminderEmail.mockClear();
    sendsBeforePause.length = 0;

    // Skip only the SMTP delay. Record when it finishes so a missing await fails.
    const schedule = globalThis.setTimeout;
    vi.spyOn(globalThis, "setTimeout").mockImplementation(
      (callback, ms, ...args) => {
        if (ms !== 600) return schedule(callback, ms, ...args);
        return schedule(() => {
          sendsBeforePause.push(sendTrialReminderEmail.mock.calls.length);
          callback(...args);
        }, 0);
      },
    );
  });

  it("warns the owner before the trial ends", async () => {
    const { user } = await seedTrial(new Date(Date.now() + 2.5 * DAY));

    await checkTrialReminders();

    expect(recipients()).toEqual([user.email]);
    const [, subject, data] = sendTrialReminderEmail.mock.calls[0] as [
      string,
      string,
      { daysLeft: number },
    ];
    expect(subject).toContain("ends in 3 days");
    expect(data.daysLeft).toBe(3);
  });

  it("sends and records a lapsed trial reminder only once", async () => {
    const { user, workspace } = await seedTrial(new Date(Date.now() - DAY));

    await checkTrialReminders();

    expect(recipients()).toEqual([user.email]);
    const [, subject, data] = sendTrialReminderEmail.mock.calls[0] as [
      string,
      string,
      { daysLeft: number },
    ];
    expect(subject).toContain("has ended");
    expect(data.daysLeft).toBe(0);

    const rows = await db
      .select()
      .from(schema.billingReminderSentTable)
      .where(eq(schema.billingReminderSentTable.workspaceId, workspace.id));

    expect(rows).toHaveLength(1);
    expect(rows[0]?.reminderType).toBe("trial_expired");

    await checkTrialReminders();
    expect(sendTrialReminderEmail).toHaveBeenCalledTimes(1);
  });

  it("skips undated, distant, founding-free and paid workspaces", async () => {
    await seedTrial(null);
    await seedTrial(new Date(Date.now() + 9 * DAY));
    await seedTrial(new Date(Date.now() - DAY), { foundingFree: true });
    await seedTrial(new Date(Date.now() - DAY), {
      creemSubscriptionId: `sub_${randomUUID()}`,
      status: "active",
    });

    await checkTrialReminders();

    expect(sendTrialReminderEmail).not.toHaveBeenCalled();
  });

  it("shares one cap across both reminder types and leaves unsent rows for the next run", async () => {
    for (let i = 0; i < 2; i++) {
      await seedTrial(new Date(Date.now() + 2.5 * DAY));
      await seedTrial(new Date(Date.now() - DAY));
    }
    await checkTrialReminders();
    expect(sendTrialReminderEmail).toHaveBeenCalledTimes(2);
    expect(
      await db.select().from(schema.billingReminderSentTable),
    ).toHaveLength(2);
    await checkTrialReminders();
    expect(sendTrialReminderEmail).toHaveBeenCalledTimes(4);
    expect(new Set(recipients()).size).toBe(4);
    expect(sendsBeforePause).toEqual([1, 3]);
    expect(
      await db.select().from(schema.billingReminderSentTable),
    ).toHaveLength(4);
  });

  it("spends only the remaining budget on the second reminder type", async () => {
    const ending = await seedTrial(new Date(Date.now() + 2.5 * DAY));
    for (let i = 0; i < 3; i++) await seedTrial(new Date(Date.now() - DAY));
    await checkTrialReminders();
    expect(sendTrialReminderEmail).toHaveBeenCalledTimes(2);
    expect(recipients()).toContain(ending.user.email);
    const rows = await db.select().from(schema.billingReminderSentTable);
    expect(rows.map((row) => row.reminderType).sort()).toEqual([
      "trial_ending",
      "trial_expired",
    ]);
  });

  it("counts failed attempts against the cap and continues without retrying claimed mail", async () => {
    await seedTrial(new Date(Date.now() + 2.5 * DAY));
    await seedTrial(new Date(Date.now() - 3 * DAY));
    await seedTrial(new Date(Date.now() - DAY));
    sendTrialReminderEmail.mockRejectedValueOnce(new Error("mail rejected"));
    const log = vi.spyOn(console, "log").mockImplementation(() => {});
    try {
      expect(await checkTrialReminders()).toEqual({ degraded: true });
      expect(recipients()).toHaveLength(2);
      expect(sendsBeforePause).toEqual([1]);
      expect(log).toHaveBeenCalledWith("Sent 1 trial reminder email(s)");
      expect(await checkTrialReminders()).toEqual({ degraded: false });
      expect(recipients()).toHaveLength(3);
      expect(new Set(recipients()).size).toBe(3);
    } finally {
      log.mockRestore();
    }
  });

  it("limits the batch to the two most urgent trials in order", async () => {
    const next = await seedTrial(new Date(Date.now() - 2 * DAY));
    await seedTrial(new Date(Date.now() - DAY));
    const soonest = await seedTrial(new Date(Date.now() - 9 * DAY));

    await checkTrialReminders();

    expect(recipients()).toEqual([soonest.user.email, next.user.email]);
  });

  it("emails both owners once even when one has twenty workspaces", async () => {
    const lapsed = new Date(Date.now() - DAY);
    const { user } = await seedTrial(lapsed);
    for (let i = 0; i < 19; i++) {
      await addWorkspaceOwnedBy(user.id, lapsed);
    }
    const other = await seedTrial(lapsed);

    await checkTrialReminders();

    expect(recipients().sort()).toEqual([user.email, other.user.email].sort());
  });
});
