import type { ChatWebhookFormValues } from "./chat-webhook-form-values";
import type { ChatWebhookRequest } from "@/fetchers/chat-webhook-integration";
import type { ChatWebhookProvider } from "./chat-webhook-provider";
import { isValidChatWebhookUrl } from "./is-valid-chat-webhook-url";

export function buildChatWebhookRequest(
  values: ChatWebhookFormValues,
  connected: boolean,
  provider: Pick<ChatWebhookProvider, "webhookUrlPattern">,
): ChatWebhookRequest | { kind: "invalid" } {
  const webhookUrl = values.webhookUrl.trim();
  const channelName = values.channelName.trim();
  const validUrl = isValidChatWebhookUrl(
    webhookUrl,
    provider.webhookUrlPattern,
  );

  if (!connected) {
    if (!validUrl) {
      return { kind: "invalid" };
    }

    return {
      kind: "create",
      json: {
        webhookUrl,
        channelName: channelName || undefined,
        events: values.events,
      },
    };
  }

  if (webhookUrl && !validUrl) {
    return { kind: "invalid" };
  }

  return {
    kind: "update",
    json: {
      webhookUrl: webhookUrl || undefined,
      channelName: channelName || null,
      events: values.events,
    },
  };
}
