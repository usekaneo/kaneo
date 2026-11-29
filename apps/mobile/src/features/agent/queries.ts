import { useQuery } from "@tanstack/react-query";

import type { AgentRunStatus } from "@/lib/api/agent-types";
import { api } from "@/lib/api/endpoints";
import { useSession } from "@/lib/session";

export function agentKey(workspaceId: string) {
  return ["agent", workspaceId] as const;
}

export function isAgentActive(status: AgentRunStatus) {
  return status === "queued" || status === "running";
}

export function useAgentConfig(workspaceId: string) {
  const session = useSession();
  return useQuery({
    queryKey: [...agentKey(workspaceId), "config"],
    queryFn: () => api.agentConfig(workspaceId),
    enabled: Boolean(workspaceId) && session?.credentialType === "bearer",
    retry: false,
  });
}
