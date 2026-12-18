import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useRef } from "react";
import {
  agentPromptToPlainText,
  getAgentMentionRefs,
} from "@/components/agent/mention/agent-mention-token";
import createAgentConversation from "@/fetchers/agent/create-agent-conversation";
import createAgentRun from "@/fetchers/agent/create-agent-run";
import { agentQueryKeys } from "@/hooks/queries/agent/agent-query-keys";
import { useAgentModel } from "@/hooks/use-agent-model";
import type { AgentRunAttachmentInput } from "@/types/agent";

type SendAgentPromptInput = {
  conversationId?: string;
  prompt: string;
  attachments: AgentRunAttachmentInput[];
};

type PromptAttempt = {
  key: string;
  requestId: string;
  targetId: Promise<string>;
};

function useSendAgentPrompt(workspaceId: string, projectId?: string) {
  const queryClient = useQueryClient();
  const { model } = useAgentModel(workspaceId);
  const retry = useRef<PromptAttempt | null>(null);

  return useMutation({
    mutationFn: async ({
      conversationId,
      prompt,
      attachments,
    }: SendAgentPromptInput) => {
      const key = JSON.stringify([
        workspaceId,
        projectId,
        conversationId,
        model,
        prompt,
        attachments,
      ]);
      let attempt = retry.current;
      if (attempt?.key !== key) {
        attempt = {
          key,
          requestId: crypto.randomUUID(),
          targetId: conversationId
            ? Promise.resolve(conversationId)
            : createAgentConversation(workspaceId, {
                title: agentPromptToPlainText(prompt).slice(0, 120),
                ...(projectId ? { projectId } : {}),
              }).then(({ id }) => id),
        };
        retry.current = attempt;
      }
      const targetId = await attempt.targetId.catch((error) => {
        if (retry.current === attempt) retry.current = null;
        throw error;
      });
      // An accepted run can lose its HTTP reply. Retry the same request
      // and reuse the conversation made before the original attempt.
      const run = await createAgentRun(workspaceId, targetId, {
        requestId: attempt.requestId,
        prompt,
        attachments,
        mentions: getAgentMentionRefs(prompt),
        ...(model ? { model } : {}),
      });
      if (retry.current === attempt) retry.current = null;
      return { conversationId: targetId, runId: run.id };
    },
    onSuccess: ({ conversationId }) => {
      void queryClient.invalidateQueries({
        queryKey: [...agentQueryKeys.all(workspaceId), "conversations"],
      });
      void queryClient.invalidateQueries({
        queryKey: agentQueryKeys.recentRuns(workspaceId),
      });
      return queryClient.invalidateQueries({
        queryKey: agentQueryKeys.conversationRuns(workspaceId, conversationId),
      });
    },
  });
}

export default useSendAgentPrompt;
