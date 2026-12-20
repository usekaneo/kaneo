import { useQuery } from "@tanstack/react-query";
import { getAiCredit } from "@/fetchers/billing/ai-credit";

export function useAiCredit(workspaceId: string | undefined, topupId?: string) {
  return useQuery({
    queryKey: ["billing", workspaceId, "ai", topupId],
    queryFn: () => getAiCredit(workspaceId!, topupId),
    enabled: Boolean(workspaceId),
    refetchInterval: 10000,
  });
}
