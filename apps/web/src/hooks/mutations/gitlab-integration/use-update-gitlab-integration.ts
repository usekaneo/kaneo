import { useMutation, useQueryClient } from "@tanstack/react-query";
import updateGitlabIntegration, {
  type UpdateGitlabIntegrationRequest,
} from "@/fetchers/gitlab-integration/update-gitlab-integration";

export function useUpdateGitlabIntegration() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: ({
      projectId,
      integrationId,
      json,
    }: {
      projectId: string;
      integrationId: string;
      json: UpdateGitlabIntegrationRequest;
    }) => updateGitlabIntegration(projectId, integrationId, json),
    onSuccess: (_, { projectId }) => {
      queryClient.invalidateQueries({
        queryKey: ["gitlab-integration", projectId],
      });
    },
  });
}
