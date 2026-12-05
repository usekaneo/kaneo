import { useMutation, useQueryClient } from "@tanstack/react-query";
import { automationQueryKeys } from "@/hooks/queries/agent-automation/automation-query-keys";
import setAgentConversationSharing from "@/fetchers/agent/set-agent-conversation-sharing";
import { agentQueryKeys } from "@/hooks/queries/agent/agent-query-keys";
import type { AgentConversationDetail } from "@/types/agent";

function useSetAgentConversationSharing(
  workspaceId: string,
  conversationId: string,
) {
  const queryClient = useQueryClient();
  const conversationKey = agentQueryKeys.conversation(
    workspaceId,
    conversationId,
  );

  return useMutation({
    mutationFn: (shared: boolean) =>
      setAgentConversationSharing(workspaceId, conversationId, shared),
    onSuccess: ({ sharedAt }) => {
      queryClient.setQueryData<AgentConversationDetail>(
        conversationKey,
        (current) => (current ? { ...current, sharedAt } : current),
      );
      void queryClient.invalidateQueries({
        queryKey: automationQueryKeys.all(workspaceId),
      });
      void queryClient.invalidateQueries({
        queryKey: agentQueryKeys.recentRuns(workspaceId),
      });
      void queryClient.invalidateQueries({
        queryKey: [...agentQueryKeys.all(workspaceId), "conversations"],
      });
    },
    onSettled: () =>
      queryClient.invalidateQueries({
        queryKey: conversationKey,
      }),
  });
}

export default useSetAgentConversationSharing;
