import { useQuery } from "@tanstack/react-query";
import listGitlabIntegrations from "@/fetchers/gitlab-integration/list-gitlab-integrations";

function useGitlabIntegrations(projectId: string) {
  return useQuery({
    queryKey: ["gitlab-integration", projectId],
    queryFn: () => listGitlabIntegrations(projectId),
    enabled: Boolean(projectId),
  });
}

export default useGitlabIntegrations;
