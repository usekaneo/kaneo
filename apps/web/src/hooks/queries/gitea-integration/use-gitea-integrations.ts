import { useQuery } from "@tanstack/react-query";
import listGiteaIntegrations from "@/fetchers/gitea-integration/list-gitea-integrations";

function useGiteaIntegrations(projectId: string) {
  return useQuery({
    queryKey: ["gitea-integration", projectId],
    queryFn: () => listGiteaIntegrations(projectId),
    enabled: Boolean(projectId),
  });
}

export default useGiteaIntegrations;
