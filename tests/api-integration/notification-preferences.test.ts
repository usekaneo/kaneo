import { afterEach, beforeEach, expect, it, vi } from "vite-plus/test";
import db, { schema } from "../../apps/api/src/database";
import {
  getNotificationPreferences,
  updateNotificationPreferences,
  upsertWorkspaceRule,
} from "../../apps/api/src/notification-preferences/service";
import { assertPublicWebhookDestination } from "../../apps/api/src/plugins/generic-webhook/config";
import { resetTestDatabase } from "./helpers/database";
import { createWorkspaceMember } from "./helpers/fixtures";

vi.mock("../../apps/api/src/plugins/generic-webhook/config", () => ({
  assertPublicWebhookDestination: vi.fn(),
}));

beforeEach(async () => {
  await resetTestDatabase();
  vi.stubEnv("NOTIFICATION_SECRET_ENCRYPTION_KEY", "notifications-test");
  vi.mocked(assertPublicWebhookDestination).mockReset();
});
afterEach(() => vi.unstubAllEnvs());

it.each([false, true])(
  "preserves concurrent reminder edits during channel validation (existing row %s)",
  async (existing) => {
    const { user } = await createWorkspaceMember();
    if (existing)
      await updateNotificationPreferences(user.id, user.email, {
        taskCommentEnabled: false,
      });
    const started = Promise.withResolvers<void>();
    const gate = Promise.withResolvers<void>();
    vi.mocked(assertPublicWebhookDestination).mockImplementationOnce(() => {
      started.resolve();
      return gate.promise;
    });
    const channel = updateNotificationPreferences(user.id, user.email, {
      webhookEnabled: true,
      webhookUrl: "https://hooks.example.test/receive",
    });
    await started.promise;
    try {
      await updateNotificationPreferences(user.id, user.email, {
        dueDateReminderLeadTimeMinutes: 2880,
        dueDateReminderEnabled: false,
      });
    } finally {
      gate.resolve();
    }
    await channel;
    expect(await getNotificationPreferences(user.id, user.email)).toMatchObject(
      {
        webhookEnabled: true,
        taskCommentEnabled: !existing,
        dueDateReminderEnabled: false,
        dueDateReminderLeadTimeMinutes: 2880,
      },
    );
  },
);

it("clears every channel on disconnect, including its endpoint and stored credentials", async () => {
  const { user, workspace } = await createWorkspaceMember();
  await updateNotificationPreferences(user.id, user.email, {
    ntfyEnabled: true,
    ntfyServerUrl: "https://ntfy.example.test",
    ntfyTopic: "updates",
    ntfyToken: "test-ntfy",
    gotifyEnabled: true,
    gotifyServerUrl: "https://gotify.example.test",
    gotifyToken: "test-gotify",
    webhookEnabled: true,
    webhookUrl: "https://hooks.example.test/events",
    webhookSecret: "test-hook",
  });
  await upsertWorkspaceRule(user.id, workspace.id, user.email, {
    isActive: true,
    emailEnabled: false,
    ntfyEnabled: true,
    gotifyEnabled: true,
    webhookEnabled: true,
    projectMode: "all",
  });
  vi.mocked(assertPublicWebhookDestination).mockClear();
  const disconnected = {
    ntfyEnabled: false,
    ntfyServerUrl: null,
    ntfyTopic: null,
    ntfyToken: null,
    gotifyEnabled: false,
    gotifyServerUrl: null,
    gotifyToken: null,
    webhookEnabled: false,
    webhookUrl: null,
    webhookSecret: null,
  };
  const result = await updateNotificationPreferences(
    user.id,
    user.email,
    disconnected,
  );
  expect(result).toMatchObject({
    ntfyConfigured: false,
    gotifyConfigured: false,
    webhookConfigured: false,
    workspaces: [
      { ntfyEnabled: false, gotifyEnabled: false, webhookEnabled: false },
    ],
  });
  expect(
    await db.query.userNotificationPreferenceTable.findFirst(),
  ).toMatchObject(disconnected);
  expect(assertPublicWebhookDestination).not.toHaveBeenCalled();
});

it("leaves an existing destination and its encrypted secret alone on event edits", async () => {
  const { user } = await createWorkspaceMember();
  await updateNotificationPreferences(user.id, user.email, {
    gotifyEnabled: true,
    gotifyServerUrl: "https://gotify.example.test",
    gotifyToken: "fixture-token",
  });
  const [before] = await db
    .select()
    .from(schema.userNotificationPreferenceTable);
  expect(before.gotifyToken).not.toBe("fixture-token");
  vi.mocked(assertPublicWebhookDestination).mockRejectedValue(
    new Error("destination offline"),
  );
  const result = await updateNotificationPreferences(user.id, user.email, {
    taskCommentEnabled: false,
  });
  expect(result).toMatchObject({
    taskCommentEnabled: false,
    gotifyEnabled: true,
    gotifyTokenConfigured: true,
  });
  const [after] = await db
    .select()
    .from(schema.userNotificationPreferenceTable);
  expect(after.gotifyToken).toBe(before.gotifyToken);
});

it("still rejects incomplete or disallowed destinations without saving other edits", async () => {
  const { user } = await createWorkspaceMember();
  await expect(
    updateNotificationPreferences(user.id, user.email, {
      gotifyEnabled: true,
      gotifyServerUrl: "https://gotify.example.test",
    }),
  ).rejects.toMatchObject({ status: 400 });
  vi.mocked(assertPublicWebhookDestination).mockRejectedValue(
    new Error("invalid URL"),
  );
  await expect(
    updateNotificationPreferences(user.id, user.email, {
      webhookEnabled: true,
      webhookUrl: "https://hooks.example.test",
      taskStatusChangeEnabled: false,
    }),
  ).rejects.toMatchObject({ status: 400 });
  expect(
    await db.select().from(schema.userNotificationPreferenceTable),
  ).toEqual([]);
});

it.each([null, "https://new.example.test/receive"])(
  "does not apply a delayed credential to a changed destination (%s)",
  async (replacement) => {
    const { user } = await createWorkspaceMember();
    await updateNotificationPreferences(user.id, user.email, {
      webhookEnabled: true,
      webhookUrl: "https://first.example.test/receive",
    });
    const started = Promise.withResolvers<void>();
    const gate = Promise.withResolvers<void>();
    vi.mocked(assertPublicWebhookDestination).mockImplementationOnce(() => {
      started.resolve();
      return gate.promise;
    });
    const delayed = updateNotificationPreferences(user.id, user.email, {
      webhookSecret: "new-secret",
      webhookEnabled: true,
    });
    await started.promise;
    try {
      await updateNotificationPreferences(user.id, user.email, {
        webhookUrl: replacement,
        webhookEnabled: Boolean(replacement),
        webhookSecret: null,
      });
    } finally {
      gate.resolve();
    }
    await expect(delayed).rejects.toMatchObject({ status: 409 });
    expect(await getNotificationPreferences(user.id, user.email)).toMatchObject(
      {
        webhookEnabled: Boolean(replacement),
        webhookUrl: replacement,
        webhookSecretConfigured: false,
      },
    );
  },
);
