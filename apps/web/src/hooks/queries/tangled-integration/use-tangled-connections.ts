import { useQuery } from "@tanstack/react-query";
import { listTangledConnections } from "@/fetchers/tangled-integration/connection";

export function useTangledConnections(projectId: string) {
  return useQuery({
    queryKey: ["tangled-integration", projectId],
    queryFn: () => listTangledConnections(projectId),
    enabled: Boolean(projectId),
  });
}
