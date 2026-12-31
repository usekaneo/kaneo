import * as v from "valibot";
import { configValidator } from "../config-validator";
import { assertPublicWebhookDestination } from "../generic-webhook/config";
import { chatWebhookSchema } from "../notifications/chat-webhook";

export const validateMattermostConfig = configValidator(
  chatWebhookSchema(
    v.pipe(
      v.string(),
      v.regex(/^https:\/\/[^\s]+$/, "Webhook URL must be an HTTPS URL"),
    ),
  ),
  ({ webhookUrl }) => assertPublicWebhookDestination(webhookUrl),
);
