import type { ChatWebhookId } from "@/fetchers/chat-webhook-integration";

export type ChatWebhookProvider = {
  id: ChatWebhookId;
  name: string;
  webhookUrlPattern: RegExp;
  keys: {
    webhookPlaceholder: string;
    webhookHint: string;
    webhookInvalid: string;
    connect: string;
    saved: string;
    saveError: string;
    enabled: string;
    disabled: string;
    updateError: string;
    removed: string;
    removeError: string;
  };
};
