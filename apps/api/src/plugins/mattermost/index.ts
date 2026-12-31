import type { IntegrationPlugin } from "../types";
import { notificationHandlers } from "../notifications/handlers";
import { normalizeChatWebhook } from "../notifications/chat-webhook";
import { validateMattermostConfig } from "./config";
import { sendMattermostMessage } from "./message";

export const mattermostPlugin = {
  type: "mattermost",
  name: "Mattermost",
  ...notificationHandlers(normalizeChatWebhook, sendMattermostMessage),
  validateConfig: validateMattermostConfig,
} satisfies IntegrationPlugin;
