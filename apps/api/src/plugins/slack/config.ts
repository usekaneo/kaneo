import * as v from "valibot";
import { configValidator } from "../config-validator";
import { chatWebhookSchema } from "../notifications/chat-webhook";

const slackWebhookUrlPattern =
  /^https:\/\/hooks\.slack\.com\/services\/[A-Za-z0-9]+\/[A-Za-z0-9]+\/[A-Za-z0-9]+$/;

export const validateSlackConfig = configValidator(
  chatWebhookSchema(
    v.pipe(
      v.string(),
      v.regex(slackWebhookUrlPattern, "Invalid Slack webhook URL"),
    ),
  ),
);
