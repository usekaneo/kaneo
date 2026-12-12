import { useAuth } from "@/components/providers/auth-provider/hooks/use-auth";
import useAgentConversation from "@/hooks/queries/agent/use-agent-conversation";
import { isAgentAccessDenied } from "./is-agent-access-denied";

// Only the owner acts on a conversation; shared viewers are read-only. Until
// the conversation loads, nobody is treated as the owner.
export function useAgentConversationAccess(
  workspaceId: string,
  conversationId: string | undefined,
  watch = false,
) {
  const { user } = useAuth();
  const query = useAgentConversation(
    workspaceId,
    conversationId,
    watch ? user?.id : undefined,
  );
  const denied = isAgentAccessDenied(query.error);
  const conversation = denied ? undefined : query.data;
  const isOwner = Boolean(
    conversation && user && conversation.userId === user.id,
  );
  return { conversation, isOwner, denied, query };
}
