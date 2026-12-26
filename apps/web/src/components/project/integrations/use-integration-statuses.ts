import { useChatWebhook } from "@/hooks/queries/use-chat-webhook";
import {
  formatChannel,
  formatRepository,
  getIntegrationStatus,
} from "@/components/project/integrations/get-integration-status";
import type { IntegrationId } from "@/components/project/integrations/integration-definitions";
import useGetGenericWebhookIntegration from "@/hooks/queries/generic-webhook-integration/use-get-generic-webhook-integration";
import useGetGiteaIntegration from "@/hooks/queries/gitea-integration/use-get-gitea-integration";
import useGetGithubIntegration from "@/hooks/queries/github-integration/use-get-github-integration";
import useGetGitlabIntegration from "@/hooks/queries/gitlab-integration/use-get-gitlab-integration";
import useGetTelegramIntegration from "@/hooks/queries/telegram-integration/use-get-telegram-integration";
import { useTangledIntegration } from "@/hooks/queries/tangled-integration/use-tangled-integration";

function chatStatus({ status, data }: ReturnType<typeof useChatWebhook>) {
  return getIntegrationStatus({
    queryStatus: status,
    hasData: data !== undefined,
    configured: Boolean(data?.webhookConfigured),
    isActive: data?.isActive,
    detail: formatChannel(data?.channelName),
  });
}

// Shares query keys with the per-integration settings panels, so opening a
// panel reuses what the list already loaded.
export function useIntegrationStatuses(projectId: string) {
  const github = useGetGithubIntegration(projectId);
  const gitea = useGetGiteaIntegration(projectId);
  const gitlab = useGetGitlabIntegration(projectId);
  const slack = useChatWebhook("slack", projectId);
  const discord = useChatWebhook("discord", projectId);
  const mattermost = useChatWebhook("mattermost", projectId);
  const telegram = useGetTelegramIntegration(projectId);
  const webhook = useGetGenericWebhookIntegration(projectId);
  const tangled = useTangledIntegration(projectId);

  const statuses = {
    tangled: getIntegrationStatus({
      queryStatus: tangled.status,
      hasData: tangled.data !== undefined,
      configured: Boolean(tangled.data),
      isActive: tangled.data?.isActive,
      detail: tangled.data?.repositoryUrl,
    }),
    github: getIntegrationStatus({
      queryStatus: github.status,
      hasData: github.data !== undefined,
      configured: Boolean(github.data),
      isActive: github.data?.isActive,
      detail: formatRepository(
        github.data?.repositoryOwner,
        github.data?.repositoryName,
      ),
    }),
    gitea: getIntegrationStatus({
      queryStatus: gitea.status,
      hasData: gitea.data !== undefined,
      configured: Boolean(gitea.data),
      isActive: gitea.data?.isActive,
      detail: formatRepository(
        gitea.data?.repositoryOwner,
        gitea.data?.repositoryName,
      ),
    }),
    gitlab: getIntegrationStatus({
      queryStatus: gitlab.status,
      hasData: gitlab.data !== undefined,
      configured: Boolean(gitlab.data),
      isActive: gitlab.data?.isActive,
      detail: gitlab.data?.projectPath,
    }),
    slack: chatStatus(slack),
    discord: chatStatus(discord),
    mattermost: chatStatus(mattermost),
    telegram: getIntegrationStatus({
      queryStatus: telegram.status,
      hasData: telegram.data !== undefined,
      configured: Boolean(telegram.data?.botTokenConfigured),
      isActive: telegram.data?.isActive,
      detail: telegram.data?.chatLabel,
    }),
    webhook: getIntegrationStatus({
      queryStatus: webhook.status,
      hasData: webhook.data !== undefined,
      configured: Boolean(webhook.data?.webhookConfigured),
      isActive: webhook.data?.isActive,
    }),
  };
  const queries = {
    tangled,
    github,
    gitea,
    gitlab,
    slack,
    discord,
    mattermost,
    telegram,
    webhook,
  };

  return {
    statuses,
    retry: (id: IntegrationId) => {
      void queries[id].refetch();
    },
  };
}
