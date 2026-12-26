import { webhookStore, type WebhookRow } from "../integrations/webhook-store";
import type { z } from "../openapi";
import { genericWebhookPlugin } from "../plugins/generic-webhook";
import {
  normalizeGenericWebhookConfig,
  type GenericWebhookConfig,
} from "../plugins/generic-webhook/config";
import { maskValue } from "../integrations/mask-value";
import type { createWebhookBody, updateWebhookBody } from "./schema";

const store = webhookStore(genericWebhookPlugin);

function toResponse(row: WebhookRow) {
  const config = normalizeGenericWebhookConfig(JSON.parse(row.config));
  return {
    id: row.id,
    projectId: row.projectId,
    webhookConfigured: Boolean(config.webhookUrl),
    maskedWebhookUrl: maskValue(config.webhookUrl),
    secretConfigured: Boolean(config.secret),
    maskedSecret: maskValue(config.secret),
    events: config.events,
    dueDateReminderLeadTimeMinutes: config.dueDateReminderLeadTimeMinutes,
    isActive: row.isActive,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
}

export const genericWebhookController = {
  async get(projectId: string) {
    const row = await store.find(projectId);
    return row ? toResponse(row) : null;
  },
  async create(projectId: string, body: z.infer<typeof createWebhookBody>) {
    return toResponse(
      await store.create(projectId, normalizeGenericWebhookConfig(body)),
    );
  },
  async update(projectId: string, body: z.infer<typeof updateWebhookBody>) {
    const row = await store.update<GenericWebhookConfig>(
      projectId,
      body.isActive,
      (current) =>
        normalizeGenericWebhookConfig({
          webhookUrl: body.webhookUrl?.trim() || current.webhookUrl,
          secret:
            body.secret === undefined
              ? current.secret
              : (body.secret ?? undefined),
          events: { ...current.events, ...body.events },
          dueDateReminderLeadTimeMinutes:
            body.dueDateReminderLeadTimeMinutes ??
            current.dueDateReminderLeadTimeMinutes,
        }),
    );
    return toResponse(row);
  },
  remove: store.remove,
};
