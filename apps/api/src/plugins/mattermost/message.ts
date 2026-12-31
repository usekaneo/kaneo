import type { NotificationTask } from "../notifications/task";
import { escapeText, fieldLabel, taskLabel } from "../notifications/format";
import { postToMattermost } from "./client";
import type { ChatWebhookConfig } from "../notifications/chat-webhook";

export async function sendMattermostMessage(
  config: ChatWebhookConfig,
  title: string,
  body: string,
  data: NotificationTask,
): Promise<void> {
  const attachmentTitle = escapeText(taskLabel(data));

  await postToMattermost(config.webhookUrl, {
    text: `${title}: ${data.title}`,
    attachments: [
      {
        color: "#4f46e5",
        title: attachmentTitle,
        title_link: data.taskUrl,
        text: escapeText(body),
        fields: [
          {
            title: "Project",
            value: escapeText(data.projectName),
            short: true,
          },
          {
            title: "Status",
            value: escapeText(fieldLabel(data.status)),
            short: true,
          },
          {
            title: "Priority",
            value: escapeText(fieldLabel(data.priority)),
            short: true,
          },
          {
            title: "Triggered by",
            value: data.actorName ? escapeText(data.actorName) : "Kaneo",
            short: true,
          },
        ],
      },
    ],
  });
}
