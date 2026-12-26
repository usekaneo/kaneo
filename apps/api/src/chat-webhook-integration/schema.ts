import {
  integrationEventToggles,
  integrationEventsSchema,
} from "../integrations/event-schemas";
import { responseTimestamp, z } from "../openapi";

export const createChatWebhookBody = z.object({
  webhookUrl: z.string().min(1),
  channelName: z.string().optional(),
  events: integrationEventToggles.optional(),
});

export const updateChatWebhookBody = z.object({
  webhookUrl: z.string().optional(),
  channelName: z.string().nullable().optional(),
  isActive: z.boolean().optional(),
  events: integrationEventToggles.optional(),
});

// The webhook URL is a bearer credential, so only a masked form is returned.
export function chatWebhookResponse(name: string) {
  return z
    .object({
      id: z.string(),
      projectId: z.string(),
      channelName: z.string().nullable(),
      webhookConfigured: z.boolean(),
      maskedWebhookUrl: z.string().openapi({
        description:
          "The webhook URL with its secret path segment masked, or an empty string when none is set.",
      }),
      events: integrationEventsSchema,
      isActive: z.boolean().nullable(),
      createdAt: responseTimestamp,
      updatedAt: responseTimestamp,
    })
    .openapi(`${name}Integration`);
}
