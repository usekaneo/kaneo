import { useQuery } from "@tanstack/react-query";
import listGithubIntegrations from "@/fetchers/github-integration/list-github-integrations";

function useGithubIntegrations(projectId: string) {
  return useQuery({
    queryKey: ["github-integration", projectId],
    queryFn: () => listGithubIntegrations(projectId),
    enabled: Boolean(projectId),
  });
}

export default useGithubIntegrations;
