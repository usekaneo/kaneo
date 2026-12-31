import { z } from "zod/v4";
import {
  chatEventsSchema,
  toChatEvents,
} from "@/components/project/integrations/chat-webhook/chat-events";
import type { TelegramIntegration } from "@/fetchers/telegram-integration";

export type TelegramFormValues = z.infer<typeof telegramFormSchema>;

export const telegramFormSchema = z.object({
  botToken: z.string(),
  serverUrl: z.string(),
  chatId: z.string(),
  threadId: z.string(),
  chatLabel: z.string(),
  disableLinkPreview: z.boolean(),
  events: chatEventsSchema,
});

export function toTelegramFormValues(
  integration: TelegramIntegration | undefined,
): TelegramFormValues {
  return {
    botToken: "",
    serverUrl: integration?.serverUrl ?? "",
    chatId: integration?.chatId ?? "",
    threadId: integration?.threadId ? String(integration.threadId) : "",
    chatLabel: integration?.chatLabel ?? "",
    disableLinkPreview: integration?.disableLinkPreview === true,
    events: toChatEvents(integration?.events),
  };
}
