import { useQuery } from "@tanstack/react-query";
import { getTangledOutcome } from "@/fetchers/tangled-integration/connection";

export function useTangledOutcome(projectId: string, integrationId: string) {
  return useQuery({
    queryKey: ["tangled-outcome", projectId, integrationId],
    queryFn: () => getTangledOutcome(projectId, integrationId),
    enabled: Boolean(projectId),
    refetchInterval: 30_000,
  });
}
