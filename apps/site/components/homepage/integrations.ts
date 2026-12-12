export const repositoryIntegrations = [
  { id: "github", name: "GitHub" },
  { id: "gitlab", name: "GitLab" },
  { id: "gitea", name: "Gitea" },
] as const;

export const notificationIntegrations = [
  { id: "slack", name: "Slack" },
  { id: "discord", name: "Discord" },
  { id: "mattermost", name: "Mattermost" },
  { id: "telegram", name: "Telegram" },
] as const;

const [github, gitlab, gitea] = repositoryIntegrations;
const [slack, discord, mattermost, telegram] = notificationIntegrations;

export const featuredIntegrations = [
  github,
  slack,
  gitlab,
  discord,
  telegram,
  gitea,
  mattermost,
];
