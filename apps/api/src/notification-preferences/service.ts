import { maskValue } from "../integrations/mask-value";
import { and, eq, inArray, or, sql } from "drizzle-orm";
import { HTTPException } from "hono/http-exception";
import db from "../database";
import {
  projectTable,
  userNotificationPreferenceTable,
  userNotificationWorkspaceProjectTable,
  userNotificationWorkspaceRuleTable,
  workspaceUserTable,
} from "../database/schema";
import { findInaccessibleProjectIds } from "../project-access/find-inaccessible-project-ids";
import { projectAccessCondition } from "../project-access/project-access-condition";
import { findHiddenRuleProjectIds } from "./find-hidden-rule-project-ids";
import { decryptSecret, encryptSecret } from "./secrets";
import { validateChannels } from "./validate-channels";
import type { z } from "zod";
import type { notificationPreferenceSchema } from "./response";
import type {
  UpdateNotificationPreferenceInput,
  UpsertWorkspaceRuleInput,
} from "./schema";

type NotificationPreferenceResponse = z.infer<
  typeof notificationPreferenceSchema
>;

const channelFields = [
  ["emailEnabled"],
  ["ntfyEnabled", "ntfyServerUrl", "ntfyTopic", "ntfyToken"],
  ["gotifyEnabled", "gotifyServerUrl", "gotifyToken"],
  ["webhookEnabled", "webhookUrl", "webhookSecret"],
] as const;
const channelKeys = channelFields.map(([enabled]) => enabled);

async function assertWorkspaceMembership(userId: string, workspaceId: string) {
  const [membership] = await db
    .select({ workspaceId: workspaceUserTable.workspaceId })
    .from(workspaceUserTable)
    .where(
      and(
        eq(workspaceUserTable.userId, userId),
        eq(workspaceUserTable.workspaceId, workspaceId),
      ),
    )
    .limit(1);

  if (!membership) {
    throw new HTTPException(403, {
      message: "You don't have access to this workspace",
    });
  }
}

async function validateProjectSelection(
  userId: string,
  workspaceId: string,
  selectedProjectIds: string[],
  hiddenProjectIds: string[] = [],
) {
  if (selectedProjectIds.length === 0 && hiddenProjectIds.length === 0) {
    throw new HTTPException(400, {
      message: "Select at least one project for selected project mode",
    });
  }

  const projects = await db
    .select({ id: projectTable.id })
    .from(projectTable)
    .where(
      and(
        eq(projectTable.workspaceId, workspaceId),
        inArray(projectTable.id, selectedProjectIds),
        projectAccessCondition(userId, projectTable.id),
      ),
    );

  if (projects.length !== new Set(selectedProjectIds).size) {
    throw new HTTPException(400, {
      message: "One or more selected projects are invalid",
    });
  }
}

export async function getNotificationPreferences(
  userId: string,
  emailAddress: string | null,
): Promise<NotificationPreferenceResponse> {
  const preference = await db.query.userNotificationPreferenceTable.findFirst({
    where: eq(userNotificationPreferenceTable.userId, userId),
  });

  const decryptedPreference = preference
    ? {
        ...preference,
        ntfyToken: decryptSecret(preference.ntfyToken),
        gotifyToken: decryptSecret(preference.gotifyToken),
        webhookSecret: decryptSecret(preference.webhookSecret),
      }
    : null;

  const rules = await db.query.userNotificationWorkspaceRuleTable.findMany({
    where: eq(userNotificationWorkspaceRuleTable.userId, userId),
    with: {
      workspace: true,
      selectedProjects: true,
    },
    orderBy: (table, { asc }) => [asc(table.createdAt)],
  });
  const hiddenProjectIds = new Set(
    await findInaccessibleProjectIds(
      userId,
      rules.flatMap((rule) =>
        rule.selectedProjects.map((project) => project.projectId),
      ),
    ),
  );

  return {
    emailAddress,
    emailEnabled: decryptedPreference?.emailEnabled ?? false,
    ntfyEnabled: decryptedPreference?.ntfyEnabled ?? false,
    ntfyConfigured: Boolean(
      decryptedPreference?.ntfyServerUrl && decryptedPreference?.ntfyTopic,
    ),
    ntfyServerUrl: decryptedPreference?.ntfyServerUrl ?? null,
    ntfyTopic: decryptedPreference?.ntfyTopic ?? null,
    ntfyTokenConfigured: Boolean(decryptedPreference?.ntfyToken),
    maskedNtfyToken: maskValue(decryptedPreference?.ntfyToken),
    gotifyEnabled: decryptedPreference?.gotifyEnabled ?? false,
    gotifyConfigured: Boolean(
      decryptedPreference?.gotifyServerUrl && decryptedPreference?.gotifyToken,
    ),
    gotifyServerUrl: decryptedPreference?.gotifyServerUrl ?? null,
    gotifyTokenConfigured: Boolean(decryptedPreference?.gotifyToken),
    maskedGotifyToken: maskValue(decryptedPreference?.gotifyToken),
    webhookEnabled: decryptedPreference?.webhookEnabled ?? false,
    webhookConfigured: Boolean(decryptedPreference?.webhookUrl),
    webhookUrl: decryptedPreference?.webhookUrl ?? null,
    webhookSecretConfigured: Boolean(decryptedPreference?.webhookSecret),
    maskedWebhookSecret: maskValue(decryptedPreference?.webhookSecret),
    taskAssignmentEnabled: preference?.taskAssignmentEnabled ?? true,
    taskCommentEnabled: preference?.taskCommentEnabled ?? true,
    taskStatusChangeEnabled: preference?.taskStatusChangeEnabled ?? true,
    dueDateReminderEnabled: preference?.dueDateReminderEnabled ?? true,
    dueDateReminderLeadTimeMinutes:
      preference?.dueDateReminderLeadTimeMinutes ?? 1440,
    workspaces: rules.map((rule) => ({
      id: rule.id,
      workspaceId: rule.workspaceId,
      workspaceName: rule.workspace.name,
      isActive: rule.isActive ?? true,
      emailEnabled: rule.emailEnabled ?? false,
      ntfyEnabled: rule.ntfyEnabled ?? false,
      gotifyEnabled: rule.gotifyEnabled ?? false,
      webhookEnabled: rule.webhookEnabled ?? false,
      projectMode:
        rule.projectMode === "selected" ? "selected" : ("all" as const),
      selectedProjectIds: rule.selectedProjects
        .map((project) => project.projectId)
        .filter((projectId) => !hiddenProjectIds.has(projectId)),
      createdAt: rule.createdAt,
      updatedAt: rule.updatedAt,
    })),
    createdAt: preference?.createdAt ?? null,
    updatedAt: preference?.updatedAt ?? null,
  };
}

export async function updateNotificationPreferences(
  userId: string,
  emailAddress: string | null,
  input: UpdateNotificationPreferenceInput,
): Promise<NotificationPreferenceResponse> {
  const patch = { ...input };
  for (const key of [
    "ntfyServerUrl",
    "ntfyTopic",
    "ntfyToken",
    "gotifyServerUrl",
    "gotifyToken",
    "webhookUrl",
    "webhookSecret",
  ] as const) {
    const value = input[key];
    if (typeof value === "string") patch[key] = value.trim() || null;
  }

  const touched = channelFields.filter((fields) =>
    fields.some((key) => patch[key] !== undefined),
  );
  const existing = touched.length
    ? await db.query.userNotificationPreferenceTable.findFirst({
        where: eq(userNotificationPreferenceTable.userId, userId),
      })
    : undefined;
  await validateChannels(patch, existing, emailAddress);

  // Destination validation can wait for DNS. Only guard the channels it read,
  // so a simultaneous reminder edit or a first insert can still succeed.
  const unchanged = and(
    ...touched.flatMap(([enabled, ...settings]) => [
      eq(
        userNotificationPreferenceTable[enabled],
        existing?.[enabled] ?? false,
      ),
      ...settings.map(
        (key) =>
          sql`${userNotificationPreferenceTable[key]} is not distinct from ${existing?.[key] ?? null}`,
      ),
    ]),
  );

  const cascade: Partial<Record<(typeof channelKeys)[number], boolean>> = {};
  for (const [key] of touched) {
    if (patch[key] === false || (patch[key] && !existing?.[key])) {
      cascade[key] = patch[key];
    }
  }

  const changes = {
    ...patch,
    ntfyToken: encryptSecret(patch.ntfyToken),
    gotifyToken: encryptSecret(patch.gotifyToken),
    webhookSecret: encryptSecret(patch.webhookSecret),
  };

  await db.transaction(async (tx) => {
    const [saved] = await tx
      .insert(userNotificationPreferenceTable)
      .values({ ...changes, userId })
      .onConflictDoUpdate({
        target: userNotificationPreferenceTable.userId,
        set: { ...changes, updatedAt: new Date() },
        setWhere: unchanged,
      })
      .returning({ id: userNotificationPreferenceTable.id });

    if (!saved) {
      throw new HTTPException(409, {
        message:
          "Notification channel changed. Reload your settings and try again.",
      });
    }

    if (Object.keys(cascade).length === 0) return;
    await tx
      .update(userNotificationWorkspaceRuleTable)
      .set(cascade)
      .where(
        and(
          eq(userNotificationWorkspaceRuleTable.userId, userId),
          eq(userNotificationWorkspaceRuleTable.isActive, true),
          or(
            ...channelKeys.map((key) =>
              eq(userNotificationWorkspaceRuleTable[key], true),
            ),
          ),
        ),
      );
  });

  return getNotificationPreferences(userId, emailAddress);
}

export async function upsertWorkspaceRule(
  userId: string,
  workspaceId: string,
  emailAddress: string | null,
  input: UpsertWorkspaceRuleInput,
): Promise<NotificationPreferenceResponse> {
  await assertWorkspaceMembership(userId, workspaceId);

  const hiddenProjectIds =
    input.projectMode === "selected"
      ? await findHiddenRuleProjectIds(userId, workspaceId)
      : [];
  const { selectedProjectIds = [], ...settings } = input;
  const visibleProjectIds = selectedProjectIds.filter(
    (projectId) => !hiddenProjectIds.includes(projectId),
  );
  if (input.projectMode === "selected") {
    await validateProjectSelection(
      userId,
      workspaceId,
      visibleProjectIds,
      hiddenProjectIds,
    );
  }

  const preference = await db.query.userNotificationPreferenceTable.findFirst({
    where: eq(userNotificationPreferenceTable.userId, userId),
  });

  if (input.emailEnabled && (!preference?.emailEnabled || !emailAddress)) {
    throw new HTTPException(400, {
      message: "Enable email notifications globally before using them here",
    });
  }

  if (
    input.ntfyEnabled &&
    (!preference?.ntfyEnabled ||
      !preference.ntfyServerUrl ||
      !preference.ntfyTopic)
  ) {
    throw new HTTPException(400, {
      message: "Enable ntfy notifications globally before using them here",
    });
  }

  if (
    input.webhookEnabled &&
    (!preference?.webhookEnabled || !preference.webhookUrl)
  ) {
    throw new HTTPException(400, {
      message: "Enable webhook notifications globally before using them here",
    });
  }

  if (
    input.gotifyEnabled &&
    (!preference?.gotifyEnabled ||
      !preference.gotifyServerUrl ||
      !preference.gotifyToken)
  ) {
    throw new HTTPException(400, {
      message: "Enable Gotify notifications globally before using them here",
    });
  }

  await db.transaction(async (tx) => {
    const [rule] = await tx
      .insert(userNotificationWorkspaceRuleTable)
      .values({ ...settings, userId, workspaceId })
      .onConflictDoUpdate({
        target: [
          userNotificationWorkspaceRuleTable.userId,
          userNotificationWorkspaceRuleTable.workspaceId,
        ],
        set: settings,
      })
      .returning({ id: userNotificationWorkspaceRuleTable.id });

    if (!rule) {
      throw new HTTPException(500, {
        message: "Failed to save notification workspace rule",
      });
    }

    await tx
      .delete(userNotificationWorkspaceProjectTable)
      .where(
        eq(userNotificationWorkspaceProjectTable.workspaceRuleId, rule.id),
      );
    if (input.projectMode === "selected") {
      const projectIds = new Set([...visibleProjectIds, ...hiddenProjectIds]);
      await tx.insert(userNotificationWorkspaceProjectTable).values(
        Array.from(projectIds, (projectId) => ({
          workspaceId,
          workspaceRuleId: rule.id,
          projectId,
        })),
      );
    }
  });
  return getNotificationPreferences(userId, emailAddress);
}

export async function deleteWorkspaceRule(
  userId: string,
  workspaceId: string,
  emailAddress: string | null,
): Promise<NotificationPreferenceResponse> {
  await assertWorkspaceMembership(userId, workspaceId);

  const [deleted] = await db
    .delete(userNotificationWorkspaceRuleTable)
    .where(
      and(
        eq(userNotificationWorkspaceRuleTable.userId, userId),
        eq(userNotificationWorkspaceRuleTable.workspaceId, workspaceId),
      ),
    )
    .returning({ id: userNotificationWorkspaceRuleTable.id });
  if (!deleted) {
    throw new HTTPException(404, {
      message: "Workspace notification rule not found",
    });
  }

  return getNotificationPreferences(userId, emailAddress);
}
