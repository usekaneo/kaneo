import type { IntegrationPlugin } from "../types";
import { notificationHandlers } from "../notifications/handlers";
import { normalizeTelegramConfig, validateTelegramConfig } from "./config";
import { sendTelegramMessage } from "./message";

export const telegramPlugin = {
  type: "telegram",
  name: "Telegram",
  ...notificationHandlers(
    (config) =>
      validateTelegramConfig(config).valid
        ? normalizeTelegramConfig(config)
        : null,
    sendTelegramMessage,
  ),
  validateConfig: async (config) => validateTelegramConfig(config),
} satisfies IntegrationPlugin;
