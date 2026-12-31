import { z } from "zod/v4";
import type { GenericWebhookIntegration } from "@/fetchers/generic-webhook-integration";
import {
  genericWebhookEventsSchema,
  toGenericWebhookEvents,
} from "./generic-webhook-events";

export const MIN_LEAD_TIME_HOURS = 5 / 60;
export const MAX_LEAD_TIME_HOURS = 720;

export type GenericWebhookFormValues = z.infer<
  ReturnType<typeof createGenericWebhookFormSchema>
>;

export function createGenericWebhookFormSchema(leadTimeMessage: string) {
  return z
    .object({
      webhookUrl: z.string(),
      secret: z.string(),
      events: genericWebhookEventsSchema,
      dueDateReminderLeadTimeHours: z.number(),
    })
    .refine(
      (values) =>
        !values.events.dueDateReminder ||
        (values.dueDateReminderLeadTimeHours >= MIN_LEAD_TIME_HOURS &&
          values.dueDateReminderLeadTimeHours <= MAX_LEAD_TIME_HOURS),
      { path: ["dueDateReminderLeadTimeHours"], message: leadTimeMessage },
    );
}

export function toGenericWebhookFormValues(
  integration: GenericWebhookIntegration | undefined,
): GenericWebhookFormValues {
  return {
    webhookUrl: "",
    secret: "",
    events: toGenericWebhookEvents(integration?.events),
    dueDateReminderLeadTimeHours:
      (integration?.dueDateReminderLeadTimeMinutes ?? 1440) / 60,
  };
}
