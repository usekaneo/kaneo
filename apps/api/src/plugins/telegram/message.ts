import type { NotificationTask } from "../notifications/task";
import { escapeText, fieldLabel, taskLabel } from "../notifications/format";
import { postToTelegram } from "./client";
import { safeOutboundError } from "../../utils/outbound-request";
import { createHash } from "node:crypto";
import type { TelegramConfig } from "./config";

function getSafeTelegramTargetIdentifier(config: TelegramConfig): string {
  const hash = createHash("sha256")
    .update(`${config.chatId}:${config.threadId ?? "none"}`)
    .digest("hex")
    .slice(0, 12);

  return `tg:${hash}`;
}

function telegramTaskUrl(path: string) {
  const clientUrl = process.env.KANEO_CLIENT_URL?.trim();
  if (!clientUrl) return null;
  try {
    return new URL(path, clientUrl).toString();
  } catch {
    return null;
  }
}

export async function sendTelegramMessage(
  config: TelegramConfig,
  title: string,
  body: string,
  data: NotificationTask,
): Promise<boolean> {
  const taskUrl = telegramTaskUrl(data.path);
  const escapedTaskLabel = escapeText(taskLabel(data));
  const taskLine = taskUrl
    ? `<a href="${escapeText(taskUrl)}">${escapedTaskLabel}</a>`
    : escapedTaskLabel;

  const lines = [
    `<b>${escapeText(title)}</b>`,
    escapeText(body),
    "",
    `<b>Task:</b> ${taskLine}`,
    `<b>Project:</b> ${escapeText(data.projectName)}`,
    `<b>Status:</b> ${escapeText(fieldLabel(data.status))}`,
    `<b>Priority:</b> ${escapeText(fieldLabel(data.priority))}`,
    `<b>Triggered by:</b> ${escapeText(data.actorName ?? "Kaneo")}`,
  ];

  try {
    await postToTelegram(
      config.botToken,
      {
        chat_id: config.chatId,
        text: lines.join("\n"),
        parse_mode: "HTML",
        disable_web_page_preview: config.disableLinkPreview === true,
        message_thread_id: config.threadId,
      },
      config.serverUrl,
    );
    return true;
  } catch (error) {
    console.error("sendTelegramMessage postToTelegram failed", {
      error: safeOutboundError(error),
      telegramTarget: getSafeTelegramTargetIdentifier(config),
    });
    return false;
  }
}
