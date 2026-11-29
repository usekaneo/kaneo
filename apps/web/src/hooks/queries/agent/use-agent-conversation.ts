import { useQuery } from "@tanstack/react-query";
import getAgentConversation from "@/fetchers/agent/get-agent-conversation";
import { agentQueryKeys } from "./agent-query-keys";

function useAgentConversation(
  workspaceId: string,
  conversationId: string | undefined,
  watchForViewerId?: string,
) {
  return useQuery({
    queryKey: agentQueryKeys.conversation(workspaceId, conversationId ?? ""),
    queryFn: () => getAgentConversation(workspaceId, conversationId ?? ""),
    enabled: Boolean(conversationId),
    refetchOnMount: ({ state }) =>
      watchForViewerId && state.data?.userId !== watchForViewerId
        ? "always"
        : state.isInvalidated,
    refetchInterval: ({ state }) =>
      watchForViewerId && state.data && state.data.userId !== watchForViewerId
        ? 30_000
        : false,
  });
}

export default useAgentConversation;
