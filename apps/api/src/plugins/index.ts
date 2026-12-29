import { discordPlugin } from "./discord";
import { genericWebhookPlugin } from "./generic-webhook";
import { giteaPlugin } from "./gitea";
import { githubPlugin } from "./github";
import { setupEnvironmentWebhooks } from "./github/webhook-handler";
import { gitlabPlugin } from "./gitlab";
import { mattermostPlugin } from "./mattermost";
import { initializeEventSubscriptions, registerPlugin } from "./registry";
import { slackPlugin } from "./slack";
import { telegramPlugin } from "./telegram";
import { tangledPlugin } from "./tangled";

export const integrationPlugins = [
  githubPlugin,
  giteaPlugin,
  gitlabPlugin,
  slackPlugin,
  mattermostPlugin,
  discordPlugin,
  genericWebhookPlugin,
  telegramPlugin,
  tangledPlugin,
];

export function initializePlugins() {
  for (const plugin of integrationPlugins) {
    registerPlugin(plugin);
  }
  setupEnvironmentWebhooks();
  initializeEventSubscriptions();
}
