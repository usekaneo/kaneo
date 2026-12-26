import type { GenericWebhookRequest } from "@/fetchers/generic-webhook-integration";
import { z } from "zod/v4";
import type { GenericWebhookFormValues } from "./generic-webhook-form-values";

export function buildGenericWebhookRequest(
  values: GenericWebhookFormValues,
  connected: boolean,
): GenericWebhookRequest | { kind: "invalid" } {
  const webhookUrl = values.webhookUrl.trim();
  const secret = values.secret.trim();
  const validUrl = z
    .url({ protocol: /^https?$/ })
    .safeParse(webhookUrl).success;

  if (!validUrl && (!connected || webhookUrl)) {
    return { kind: "invalid" };
  }

  const leadTime = values.events.dueDateReminder
    ? {
        dueDateReminderLeadTimeMinutes: Math.round(
          values.dueDateReminderLeadTimeHours * 60,
        ),
      }
    : {};

  if (!connected) {
    return {
      kind: "create",
      json: {
        webhookUrl,
        secret: secret || undefined,
        events: values.events,
        ...leadTime,
      },
    };
  }

  return {
    kind: "update",
    json: {
      webhookUrl: webhookUrl || undefined,
      secret: secret || undefined,
      events: values.events,
      ...leadTime,
    },
  };
}
