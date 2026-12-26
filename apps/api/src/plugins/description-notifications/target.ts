import { createHash } from "node:crypto";

export const descriptionNotificationTypes = [
  "discord",
  "generic-webhook",
  "mattermost",
  "slack",
  "telegram",
];

export function descriptionHash(text: string | null) {
  return text === null
    ? "null"
    : createHash("sha256").update(text).digest("hex");
}

export function descriptionTarget(integration: {
  type: string;
  config: string;
  projectId: string;
  workspaceId: string;
}) {
  let config: Record<string, unknown> & {
    events?: { taskDescriptionChanged?: boolean };
  };
  try {
    config = JSON.parse(integration.config);
  } catch {
    return null;
  }
  if (config?.events?.taskDescriptionChanged !== true) return null;

  // A reconnect can reuse the integration id. Bind pending work to its actual
  // destination without persisting webhook URLs, tokens or signing secrets.
  const destinationHash = createHash("sha256")
    .update(
      JSON.stringify([
        integration.workspaceId,
        integration.projectId,
        integration.type,
        config.webhookUrl,
        config.secret,
        config.serverUrl,
        config.botToken,
        config.chatId,
        config.threadId,
      ]),
    )
    .digest("hex");
  return { config, destinationHash };
}
