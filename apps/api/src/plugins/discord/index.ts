import type { IntegrationPlugin } from "../types";
import { notificationHandlers } from "../notifications/handlers";
import { normalizeChatWebhook } from "../notifications/chat-webhook";
import { validateDiscordConfig } from "./config";
import { sendDiscordMessage } from "./message";

export const discordPlugin = {
  type: "discord",
  name: "Discord",
  ...notificationHandlers(normalizeChatWebhook, sendDiscordMessage, "**"),
  validateConfig: validateDiscordConfig,
} satisfies IntegrationPlugin;
