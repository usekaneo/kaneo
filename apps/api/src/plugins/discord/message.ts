import type { NotificationTask } from "../notifications/task";
import { fieldLabel, taskLabel } from "../notifications/format";
import { postToDiscord, sanitizeDiscordContent } from "./client";
import { safeOutboundError } from "../../utils/outbound-request";
import type { ChatWebhookConfig } from "../notifications/chat-webhook";

export async function sendDiscordMessage(
  config: ChatWebhookConfig,
  title: string,
  body: string,
  data: NotificationTask,
): Promise<boolean> {
  const safeTitle = sanitizeDiscordContent(title);
  const safeBody = sanitizeDiscordContent(body);
  const safeTaskLabel = sanitizeDiscordContent(taskLabel(data));
  const safeProjectName = sanitizeDiscordContent(data.projectName);
  const safeStatus = sanitizeDiscordContent(
    data.columnName ?? fieldLabel(data.status),
  );
  const safePriority = sanitizeDiscordContent(fieldLabel(data.priority));
  const safeActor = data.actorName
    ? sanitizeDiscordContent(data.actorName)
    : null;

  try {
    await postToDiscord(config.webhookUrl, {
      content: `${safeTitle}: ${safeTaskLabel}`,
      embeds: [
        {
          title: safeTitle,
          description: safeBody,
          url: data.taskUrl,
          color: 0x5865f2,
          fields: [
            {
              name: "Task",
              value: `[${safeTaskLabel}](${data.taskUrl})`,
              inline: true,
            },
            {
              name: "Project",
              value: safeProjectName,
              inline: true,
            },
            {
              name: "Status",
              value: safeStatus,
              inline: true,
            },
            {
              name: "Priority",
              value: safePriority,
              inline: true,
            },
          ],
          footer: {
            text: safeActor
              ? `Triggered by ${safeActor}`
              : "Triggered by Kaneo",
          },
        },
      ],
    });
    return true;
  } catch (error) {
    console.error("sendDiscordMessage postToDiscord failed", {
      error: safeOutboundError(error),
    });
    return false;
  }
}
