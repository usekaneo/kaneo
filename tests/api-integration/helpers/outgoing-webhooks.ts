import { vi } from "vite-plus/test";
import { discordPlugin } from "../../../apps/api/src/plugins/discord";
import { genericWebhookPlugin } from "../../../apps/api/src/plugins/generic-webhook";
import { mattermostPlugin } from "../../../apps/api/src/plugins/mattermost";
import { slackPlugin } from "../../../apps/api/src/plugins/slack";
import { telegramPlugin } from "../../../apps/api/src/plugins/telegram";

const post = vi.hoisted(() => ({
  webhook: vi.fn(),
  discord: vi.fn(),
  mattermost: vi.fn(),
  slack: vi.fn(),
  telegram: vi.fn(),
}));
vi.mock("../../../apps/api/src/plugins/generic-webhook/client", () => ({
  postToGenericWebhook: post.webhook,
}));
vi.mock("../../../apps/api/src/plugins/discord/client", () => ({
  postToDiscord: post.discord,
  sanitizeDiscordContent: (value: string) => value,
}));
vi.mock("../../../apps/api/src/plugins/mattermost/client", () => ({
  postToMattermost: post.mattermost,
}));
vi.mock("../../../apps/api/src/plugins/slack/client", () => ({
  postToSlack: post.slack,
}));
vi.mock("../../../apps/api/src/plugins/telegram/client", () => ({
  postToTelegram: post.telegram,
}));

const plugins = [
  genericWebhookPlugin,
  discordPlugin,
  mattermostPlugin,
  slackPlugin,
  telegramPlugin,
];

export { plugins, post };
