import { webhookStore, type WebhookRow } from "../integrations/webhook-store";
import { maskWebhookUrl } from "../integrations/mask-webhook-url";
import type { z } from "../openapi";
import {
  type ChatWebhookConfig,
  normalizeChatWebhook,
} from "../plugins/notifications/chat-webhook";
import type { IntegrationPlugin } from "../plugins/types";
import type { createChatWebhookBody, updateChatWebhookBody } from "./schema";

function toResponse(integration: WebhookRow) {
  const config = normalizeChatWebhook(JSON.parse(integration.config));
  return {
    id: integration.id,
    projectId: integration.projectId,
    channelName: config.channelName ?? null,
    webhookConfigured: Boolean(config.webhookUrl),
    maskedWebhookUrl: config.webhookUrl
      ? maskWebhookUrl(config.webhookUrl)
      : "",
    events: config.events,
    isActive: integration.isActive,
    createdAt: integration.createdAt,
    updatedAt: integration.updatedAt,
  };
}

export function chatWebhookController(plugin: IntegrationPlugin) {
  const store = webhookStore(plugin);
  return {
    async get(projectId: string) {
      const row = await store.find(projectId);
      return row ? toResponse(row) : null;
    },
    async create(
      projectId: string,
      body: z.infer<typeof createChatWebhookBody>,
    ) {
      return toResponse(
        await store.create(projectId, normalizeChatWebhook(body)),
      );
    },
    async update(
      projectId: string,
      body: z.infer<typeof updateChatWebhookBody>,
    ) {
      const row = await store.update<ChatWebhookConfig>(
        projectId,
        body.isActive,
        (current) => {
          const webhookUrl = body.webhookUrl?.trim();
          // Slack and Discord clients may send a blank URL to keep the stored secret.
          return normalizeChatWebhook({
            webhookUrl:
              plugin.type === "mattermost"
                ? (webhookUrl ?? current.webhookUrl)
                : webhookUrl || current.webhookUrl,
            channelName:
              body.channelName === undefined
                ? current.channelName
                : (body.channelName ?? undefined),
            events: { ...current.events, ...body.events },
          });
        },
      );
      return toResponse(row);
    },
    remove: store.remove,
  };
}
