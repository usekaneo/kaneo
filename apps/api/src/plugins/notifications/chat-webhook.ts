import * as v from "valibot";
import { defaultNotificationEvents, notificationEvents } from "./settings";

export function chatWebhookSchema(
  webhookUrl: v.GenericSchema<unknown, string>,
) {
  return v.object({
    webhookUrl,
    channelName: v.optional(v.string()),
    events: v.optional(notificationEvents),
  });
}

export type ChatWebhookConfig = v.InferOutput<
  ReturnType<typeof chatWebhookSchema>
>;

export function normalizeChatWebhook(config: ChatWebhookConfig) {
  return {
    ...config,
    channelName: config.channelName?.trim() || undefined,
    events: {
      ...defaultNotificationEvents,
      ...config.events,
    },
  };
}
