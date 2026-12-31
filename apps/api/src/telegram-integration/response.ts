import { integrationEventsSchema } from "../integrations/event-schemas";
import { responseTimestamp, z } from "../openapi";

// The bot token is a bearer credential, so only a masked form is returned.
export const telegramIntegrationSchema = z
  .object({
    id: z.string(),
    projectId: z.string(),
    serverUrl: z.string().nullable().openapi({
      description:
        "The self-hosted Bot API server, or null for https://api.telegram.org.",
    }),
    chatId: z.string().openapi({
      description: "The Telegram chat, group, or channel messages are sent to.",
    }),
    threadId: z.number().nullable().openapi({
      description: "Forum topic id, when the target group uses topics.",
    }),
    chatLabel: z.string().nullable().openapi({
      description: "A human-readable name for the chat, shown in the UI.",
    }),
    disableLinkPreview: z.boolean().openapi({
      description:
        "When true, Telegram notifications do not show a link preview.",
    }),
    botTokenConfigured: z.boolean(),
    maskedBotToken: z.string(),
    events: integrationEventsSchema,
    isActive: z.boolean().nullable(),
    createdAt: responseTimestamp,
    updatedAt: responseTimestamp,
  })
  .openapi("TelegramIntegration");
