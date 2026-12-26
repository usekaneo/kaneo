import type { IntegrationPlugin } from "../types";
import { notificationHandlers } from "../notifications/handlers";
import { normalizeChatWebhook } from "../notifications/chat-webhook";
import { validateSlackConfig } from "./config";
import { sendSlackMessage } from "./message";

export const slackPlugin = {
  type: "slack",
  name: "Slack",
  ...notificationHandlers(normalizeChatWebhook, sendSlackMessage, "*"),
  validateConfig: validateSlackConfig,
} satisfies IntegrationPlugin;
