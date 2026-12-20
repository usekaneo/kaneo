import { randomUUID } from "expo-crypto";
import { useRef } from "react";

import { api } from "@/lib/api/endpoints";

export function useSendPrompt(workspaceId: string, conversationId?: string) {
  const prior = useRef<{
    key: string;
    id: string;
    target: Promise<string>;
  } | null>(null);

  return async (prompt: string, model?: string) => {
    const key = JSON.stringify([workspaceId, conversationId, prompt, model]);
    if (prior.current?.key !== key) {
      prior.current = {
        key,
        id: randomUUID(),
        target: conversationId
          ? Promise.resolve(conversationId)
          : api
              .createAgentConversation(workspaceId, prompt.slice(0, 120))
              .then(({ id }) => id),
      };
    }

    const attempt = prior.current;
    const target = await attempt.target.catch((error) => {
      if (prior.current === attempt) prior.current = null;
      throw error;
    });
    const result = await api.sendAgentPrompt(workspaceId, target, {
      prompt,
      requestId: attempt.id,
      model,
    });
    if (prior.current === attempt) prior.current = null;
    return result;
  };
}
