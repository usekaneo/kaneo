import type { ChatWebhookProvider } from "./chat-webhook-provider";

export const slackChatProvider: ChatWebhookProvider = {
  id: "slack",
  name: "Slack",
  webhookUrlPattern:
    /^https:\/\/hooks\.slack\.com\/services\/[A-Za-z0-9]+\/[A-Za-z0-9]+\/[A-Za-z0-9]+$/i,
  keys: {
    webhookPlaceholder: "settings:slackIntegration.webhookPlaceholder",
    webhookHint: "settings:slackIntegration.webhookHint",
    webhookInvalid: "settings:slackIntegration.validation.webhookInvalid",
    connect: "settings:slackIntegration.connect",
    saved: "settings:slackIntegration.toast.saved",
    saveError: "settings:slackIntegration.toast.saveError",
    enabled: "settings:slackIntegration.toast.enabled",
    disabled: "settings:slackIntegration.toast.disabled",
    updateError: "settings:slackIntegration.toast.updateError",
    removed: "settings:slackIntegration.toast.removed",
    removeError: "settings:slackIntegration.toast.removeError",
  },
};

export const discordChatProvider: ChatWebhookProvider = {
  id: "discord",
  name: "Discord",
  webhookUrlPattern:
    /^https:\/\/(?:discord\.com|discordapp\.com)\/api\/webhooks\/[^/]+\/[^/\s]+$/i,
  keys: {
    webhookPlaceholder: "settings:discordIntegration.webhookPlaceholder",
    webhookHint: "settings:discordIntegration.webhookHint",
    webhookInvalid: "settings:discordIntegration.validation.webhookInvalid",
    connect: "settings:discordIntegration.connect",
    saved: "settings:discordIntegration.toast.saved",
    saveError: "settings:discordIntegration.toast.saveError",
    enabled: "settings:discordIntegration.toast.enabled",
    disabled: "settings:discordIntegration.toast.disabled",
    updateError: "settings:discordIntegration.toast.updateError",
    removed: "settings:discordIntegration.toast.removed",
    removeError: "settings:discordIntegration.toast.removeError",
  },
};

export const mattermostChatProvider: ChatWebhookProvider = {
  id: "mattermost",
  name: "Mattermost",
  webhookUrlPattern: /^https:\/\/.+/,
  keys: {
    webhookPlaceholder: "settings:mattermostIntegration.webhookPlaceholder",
    webhookHint: "settings:mattermostIntegration.webhookHint",
    webhookInvalid: "settings:mattermostIntegration.validation.webhookInvalid",
    connect: "settings:mattermostIntegration.connect",
    saved: "settings:mattermostIntegration.toast.saved",
    saveError: "settings:mattermostIntegration.toast.saveError",
    enabled: "settings:mattermostIntegration.toast.enabled",
    disabled: "settings:mattermostIntegration.toast.disabled",
    updateError: "settings:mattermostIntegration.toast.updateError",
    removed: "settings:mattermostIntegration.toast.removed",
    removeError: "settings:mattermostIntegration.toast.removeError",
  },
};
