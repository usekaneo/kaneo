import type { NotificationTask } from "../notifications/task";
import { escapeText, fieldLabel, taskLabel } from "../notifications/format";
import { postToSlack } from "./client";
import type { ChatWebhookConfig } from "../notifications/chat-webhook";

export async function sendSlackMessage(
  config: ChatWebhookConfig,
  title: string,
  body: string,
  data: NotificationTask,
): Promise<void> {
  const taskLink = `<${data.taskUrl}|${escapeText(taskLabel(data))}>`;
  const escapedTitle = escapeText(title);
  const escapedBody = escapeText(body);

  await postToSlack(config.webhookUrl, {
    text: `${title}: ${data.title}`,
    blocks: [
      {
        type: "section",
        text: {
          type: "mrkdwn",
          text: `*${escapedTitle}*\n${escapedBody}`,
        },
        fields: [
          {
            type: "mrkdwn",
            text: `*Task*\n${taskLink}`,
          },
          {
            type: "mrkdwn",
            text: `*Project*\n${escapeText(data.projectName)}`,
          },
          {
            type: "mrkdwn",
            text: `*Status*\n${escapeText(fieldLabel(data.status))}`,
          },
          {
            type: "mrkdwn",
            text: `*Priority*\n${escapeText(fieldLabel(data.priority))}`,
          },
        ],
      },
      {
        type: "context",
        elements: [
          {
            type: "mrkdwn",
            text: data.actorName
              ? `Triggered by ${escapeText(data.actorName)}`
              : "Triggered by Kaneo",
          },
        ],
      },
    ],
  });
}
