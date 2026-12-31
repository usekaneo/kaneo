import {
  slackChatProvider,
  discordChatProvider,
  mattermostChatProvider,
} from "./chat-webhook/chat-webhook-providers";
import { ChatWebhookSettings } from "./chat-webhook/chat-webhook-settings";
import type { ChatWebhookId } from "@/fetchers/chat-webhook-integration";
import { Webhook } from "lucide-react";
import type { ComponentType, SVGProps } from "react";
import { DiscordIcon } from "@/components/icons/discord-icon";
import { GiteaIcon } from "@/components/icons/gitea-icon";
import { GithubIcon } from "@/components/icons/github-icon";
import { GitlabIcon } from "@/components/icons/gitlab-icon";
import { MattermostIcon } from "@/components/icons/mattermost-icon";
import { SlackIcon } from "@/components/icons/slack-icon";
import { TelegramIcon } from "@/components/icons/telegram-icon";
import { TangledIcon } from "@/components/icons/tangled-icon";
import { GenericWebhookIntegrationSettings } from "./generic-webhook/generic-webhook-integration-settings";
import { GiteaIntegrationSettings } from "@/components/project/gitea-integration/gitea-integration-settings";
import { GitHubIntegrationSettings } from "@/components/project/github-integration/github-integration-settings";
import { GitlabIntegrationSettings } from "@/components/project/gitlab-integration/gitlab-integration-settings";
import { TelegramIntegrationSettings } from "./telegram/telegram-integration-settings";
import { TangledIntegrationSettings } from "@/components/project/tangled-integration/tangled-integration-settings";

export type IntegrationId =
  | "github"
  | "gitea"
  | "gitlab"
  | "tangled"
  | ChatWebhookId
  | "telegram"
  | "webhook";

export type IntegrationDefinition = {
  id: IntegrationId;
  category: "code" | "chat";
  name: string | { key: string };
  descriptionKey: string;
  icon: ComponentType<SVGProps<SVGSVGElement>>;
  iconClassName: string;
  Settings: ComponentType<{ projectId: string }>;
};

export const INTEGRATIONS: IntegrationDefinition[] = [
  {
    id: "tangled",
    category: "code",
    name: "Tangled",
    descriptionKey: "settings:projectIntegrations.tangledSectionSubtitle",
    icon: TangledIcon,
    iconClassName: "text-foreground",
    Settings: TangledIntegrationSettings,
  },
  {
    id: "github",
    category: "code",
    name: "GitHub",
    descriptionKey: "settings:projectIntegrations.githubSectionSubtitle",
    icon: GithubIcon,
    iconClassName: "text-foreground",
    Settings: GitHubIntegrationSettings,
  },
  {
    id: "gitea",
    category: "code",
    name: "Gitea",
    descriptionKey: "settings:projectIntegrations.giteaSectionSubtitle",
    icon: GiteaIcon,
    iconClassName: "text-[#609926]",
    Settings: GiteaIntegrationSettings,
  },
  {
    id: "gitlab",
    category: "code",
    name: "GitLab",
    descriptionKey: "settings:projectIntegrations.gitlabSectionSubtitle",
    icon: GitlabIcon,
    iconClassName: "text-[#FC6D26]",
    Settings: GitlabIntegrationSettings,
  },
  {
    id: slackChatProvider.id,
    category: "chat",
    name: slackChatProvider.name,
    descriptionKey: "settings:projectIntegrations.slackSectionSubtitle",
    icon: SlackIcon,
    iconClassName: "",
    Settings: ({ projectId }) => (
      <ChatWebhookSettings projectId={projectId} provider={slackChatProvider} />
    ),
  },
  {
    id: discordChatProvider.id,
    category: "chat",
    name: discordChatProvider.name,
    descriptionKey: "settings:projectIntegrations.discordSectionSubtitle",
    icon: DiscordIcon,
    iconClassName: "text-[#5865F2]",
    Settings: ({ projectId }) => (
      <ChatWebhookSettings
        projectId={projectId}
        provider={discordChatProvider}
      />
    ),
  },
  {
    id: mattermostChatProvider.id,
    category: "chat",
    name: mattermostChatProvider.name,
    descriptionKey: "settings:projectIntegrations.mattermostSectionSubtitle",
    icon: MattermostIcon,
    iconClassName: "text-[#0058CC] dark:text-[#5C9DFF]",
    Settings: ({ projectId }) => (
      <ChatWebhookSettings
        projectId={projectId}
        provider={mattermostChatProvider}
      />
    ),
  },
  {
    id: "telegram",
    category: "chat",
    name: "Telegram",
    descriptionKey: "settings:projectIntegrations.telegramSectionSubtitle",
    icon: TelegramIcon,
    iconClassName: "text-[#26A5E4]",
    Settings: TelegramIntegrationSettings,
  },
  {
    id: "webhook",
    category: "chat",
    name: { key: "settings:projectIntegrations.genericWebhookSectionTitle" },
    descriptionKey:
      "settings:projectIntegrations.genericWebhookSectionSubtitle",
    icon: Webhook,
    iconClassName: "text-muted-foreground",
    Settings: GenericWebhookIntegrationSettings,
  },
];
