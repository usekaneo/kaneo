import { deleteDeliveryIntegration } from "@/fetchers/delete-delivery-integration";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import type { IntegrationId } from "@/components/project/integrations/integration-definitions";
import deleteGiteaIntegration from "@/fetchers/gitea-integration/delete-gitea-integration";
import deleteGithubIntegration from "@/fetchers/github-integration/delete-github-integration";
import deleteGitlabIntegration from "@/fetchers/gitlab-integration/delete-gitlab-integration";
import { deleteTangledConnection } from "@/fetchers/tangled-integration/connection";

const disconnect = {
  tangled: deleteTangledConnection,
  github: deleteGithubIntegration,
  gitea: deleteGiteaIntegration,
  gitlab: deleteGitlabIntegration,
};

export function useDisconnectIntegration(id: IntegrationId) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationKey: ["disconnect-integration", id],
    mutationFn: async (projectId: string) => {
      if (
        id === "slack" ||
        id === "discord" ||
        id === "mattermost" ||
        id === "telegram" ||
        id === "webhook"
      ) {
        await deleteDeliveryIntegration(id, projectId);
        return;
      }
      await disconnect[id](projectId);
    },
    onSuccess: (_, projectId) => {
      if (id === "tangled")
        void queryClient.invalidateQueries({ queryKey: ["external-links"] });
      void queryClient.invalidateQueries({
        queryKey: [
          `${id === "webhook" ? "generic-webhook" : id}-integration`,
          projectId,
        ],
      });
    },
  });
}
