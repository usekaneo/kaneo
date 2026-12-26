import { useQuery } from "@tanstack/react-query";
import {
  type ChatWebhookId,
  getChatWebhook,
} from "@/fetchers/chat-webhook-integration";

export function useChatWebhook(id: ChatWebhookId, projectId: string) {
  return useQuery({
    queryKey: [`${id}-integration`, projectId],
    queryFn: () => getChatWebhook(id, projectId),
    enabled: Boolean(projectId),
  });
}
