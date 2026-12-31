import * as v from "valibot";
import { configValidator } from "../config-validator";
import { chatWebhookSchema } from "../notifications/chat-webhook";

export const validateDiscordConfig = configValidator(
  chatWebhookSchema(
    v.pipe(
      v.string(),
      v.url(),
      v.regex(
        /^https:\/\/(?:discord\.com|discordapp\.com)\/api\/webhooks\/[^/]+\/[^/\s]+$/i,
        "Enter a valid Discord webhook URL",
      ),
    ),
  ),
);
