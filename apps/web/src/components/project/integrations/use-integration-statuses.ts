import { useChatWebhook } from "@/hooks/queries/use-chat-webhook";
import {
  formatChannel,
  getIntegrationStatus,
} from "@/components/project/integrations/get-integration-status";
import type { IntegrationId } from "@/components/project/integrations/integration-definitions";
import { useRepositoryStatuses } from "@/components/project/integrations/use-repository-statuses";
import useGetGenericWebhookIntegration from "@/hooks/queries/generic-webhook-integration/use-get-generic-webhook-integration";
import useGetTelegramIntegration from "@/hooks/queries/telegram-integration/use-get-telegram-integration";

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
  const repositories = useRepositoryStatuses(projectId);
  const slack = useChatWebhook("slack", projectId);
  const discord = useChatWebhook("discord", projectId);
  const mattermost = useChatWebhook("mattermost", projectId);
  const telegram = useGetTelegramIntegration(projectId);
  const webhook = useGetGenericWebhookIntegration(projectId);

  const statuses = {
    ...repositories.statuses,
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
    ...repositories.queries,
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
