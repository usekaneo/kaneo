import { deleteDeliveryIntegration } from "@/fetchers/delete-delivery-integration";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import type { IntegrationId } from "@/components/project/integrations/integration-definitions";
import deleteGiteaIntegration from "@/fetchers/gitea-integration/delete-gitea-integration";
import listGiteaIntegrations from "@/fetchers/gitea-integration/list-gitea-integrations";
import deleteGithubIntegration from "@/fetchers/github-integration/delete-github-integration";
import listGithubIntegrations from "@/fetchers/github-integration/list-github-integrations";
import deleteGitlabIntegration from "@/fetchers/gitlab-integration/delete-gitlab-integration";
import listGitlabIntegrations from "@/fetchers/gitlab-integration/list-gitlab-integrations";
import {
  deleteTangledConnection,
  listTangledConnections,
} from "@/fetchers/tangled-integration/connection";

// A provider can have several repositories, and turning it off for the whole
// project has to remove every one of them.
const repositories = {
  tangled: {
    list: async (projectId: string) =>
      (await listTangledConnections(projectId)).map(
        ({ integrationId }) => integrationId,
      ),
    remove: deleteTangledConnection,
  },
  github: {
    list: async (projectId: string) =>
      (await listGithubIntegrations(projectId)).map(({ id }) => id),
    remove: deleteGithubIntegration,
  },
  gitea: {
    list: async (projectId: string) =>
      (await listGiteaIntegrations(projectId)).map(({ id }) => id),
    remove: deleteGiteaIntegration,
  },
  gitlab: {
    list: async (projectId: string) =>
      (await listGitlabIntegrations(projectId)).map(({ id }) => id),
    remove: deleteGitlabIntegration,
  },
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
      const { list, remove } = repositories[id];
      for (const integrationId of await list(projectId))
        await remove(projectId, integrationId);
    },
    onSettled: (_data, error, projectId) => {
      // Some repositories can be gone even when a later one fails.
      if (error && !(id in repositories)) return;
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
