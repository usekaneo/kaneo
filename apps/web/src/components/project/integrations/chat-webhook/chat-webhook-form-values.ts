import { z } from "zod/v4";
import { chatEventsSchema, toChatEvents } from "./chat-events";
import type { ChatWebhookIntegration } from "@/fetchers/chat-webhook-integration";

export type ChatWebhookFormValues = z.infer<typeof chatWebhookFormSchema>;

export const chatWebhookFormSchema = z.object({
  webhookUrl: z.string(),
  channelName: z.string(),
  events: chatEventsSchema,
});

export function toChatWebhookFormValues(
  integration: ChatWebhookIntegration | undefined,
): ChatWebhookFormValues {
  return {
    webhookUrl: "",
    channelName: integration?.channelName ?? "",
    events: toChatEvents(integration?.events),
  };
}
