import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useLocalSearchParams } from "expo-router";
import { type ComponentRef, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { KeyboardAvoidingView, Platform, ScrollView, View } from "react-native";

import {
  ErrorState,
  Loading,
  Screen,
  TopBar,
  useBottomInset,
} from "@/components/screen";
import { Txt } from "@/components/text";
import { Button } from "@/components/ui";
import { AgentComposer } from "@/features/agent/agent-composer";
import { AgentRunCard } from "@/features/agent/agent-run-card";
import {
  agentKey,
  isAgentActive,
  useAgentConfig,
} from "@/features/agent/queries";
import { useAgentPages } from "@/features/agent/use-agent-pages";
import { useSendPrompt } from "@/features/agent/use-send-prompt";
import { ApiError, userMessage } from "@/lib/api/client";
import { api } from "@/lib/api/endpoints";
import { useAction } from "@/lib/query";
import { useRealtime } from "@/lib/realtime";
import { useSession } from "@/lib/session";
import { inset, useColors } from "@/theme";

export default function AgentConversationScreen() {
  const { workspaceId, conversationId, runId } = useLocalSearchParams<{
    workspaceId: string;
    conversationId: string;
    runId?: string;
  }>();
  const { t } = useTranslation(["mobile"]);
  const c = useColors();
  const bottom = useBottomInset(10);
  const session = useSession();
  const allowed =
    Boolean(workspaceId && conversationId) &&
    session?.credentialType === "bearer";
  const client = useQueryClient();
  const config = useAgentConfig(workspaceId);
  const conversation = useQuery({
    queryKey: [...agentKey(workspaceId), "conversation", conversationId],
    queryFn: () => api.agentConversation(workspaceId, conversationId),
    enabled: allowed,
    refetchInterval: ({ state }) =>
      state.data?.userId === session?.userId ? false : 15000,
    retry: false,
  });
  const owner = Boolean(
    conversation.data && conversation.data.userId === session?.userId,
  );
  const runs = useAgentPages(
    workspaceId,
    conversationId,
    (offset) => api.agentRuns(workspaceId, conversationId, offset),
    !owner,
    allowed && conversation.isSuccess,
  );
  const selected = useQuery({
    queryKey: [...agentKey(workspaceId), "run", runId],
    queryFn: () => api.agentRun(workspaceId, runId!),
    enabled:
      Boolean(runId) &&
      conversation.isSuccess &&
      !runs.items.some((run) => run.id === runId),
    retry: false,
  });
  const active = runs.items.find((run) => isAgentActive(run.status));
  const readOnly = !owner || Boolean(conversation.data?.automationId);
  const action = useAction();
  const sendPrompt = useSendPrompt(workspaceId, conversationId);
  const [prompt, setPrompt] = useState("");
  const [model, setModel] = useState<string>();
  const scroll = useRef<ComponentRef<typeof ScrollView>>(null);
  const anchor = useRef(0);
  const [followLatest, setFollowLatest] = useState(!runId);

  useRealtime(allowed ? "api/ws/user" : null, (event) => {
    if (
      [
        "AGENT_RUN_UPDATED",
        "AGENT_JOB_UPDATED",
        "PROJECT_ACCESS_CHANGED",
        "WORKSPACE_ACCESS_REVOKED",
        "WORKSPACE_ACCESS_SYNC",
      ].includes(event.type)
    )
      void client.invalidateQueries({ queryKey: agentKey(workspaceId) });
  });

  const error = conversation.error ?? runs.error;
  const accessDenied =
    error instanceof ApiError && [403, 404].includes(error.status ?? 0);
  const selectedRun =
    selected.isSuccess && selected.data.conversationId === conversationId
      ? selected.data
      : undefined;
  const visible = [...runs.items].reverse();
  if (selectedRun && !visible.some((run) => run.id === selectedRun.id))
    visible.unshift(selectedRun);

  return (
    <Screen>
      <TopBar>
        <Txt weight="semibold" numberOfLines={1} style={{ flexShrink: 1 }}>
          {accessDenied
            ? t("mobile:agent.title")
            : (conversation.data?.title ?? t("mobile:agent.title"))}
        </Txt>
      </TopBar>
      {!allowed ? (
        <Txt style={{ padding: inset }}>{t("mobile:agent.unavailable")}</Txt>
      ) : error ? (
        <ErrorState
          message={userMessage(error)}
          onRetry={conversation.error ? conversation.refetch : runs.refetch}
        />
      ) : conversation.isPending || runs.isPending ? (
        <Loading />
      ) : (
        <KeyboardAvoidingView
          behavior={Platform.OS === "ios" ? "padding" : undefined}
          style={{ flex: 1 }}
        >
          <ScrollView
            ref={scroll}
            keyboardShouldPersistTaps="handled"
            contentContainerStyle={{
              paddingHorizontal: inset,
              paddingTop: 16,
              paddingBottom: 12,
              gap: 12,
            }}
            onContentSizeChange={() => {
              if (followLatest)
                scroll.current?.scrollToEnd({ animated: false });
              else if (anchor.current)
                scroll.current?.scrollTo({
                  y: anchor.current,
                  animated: false,
                });
            }}
          >
            {owner && (
              <Button
                size="md"
                kind="secondary"
                label={t(
                  conversation.data?.sharedAt
                    ? "mobile:agent.unshare"
                    : "mobile:agent.share",
                )}
                disabled={action.busy}
                onPress={() =>
                  void action.run(() =>
                    api.setAgentSharing(
                      workspaceId,
                      conversationId,
                      !conversation.data?.sharedAt,
                    ),
                  )
                }
              />
            )}
            {runs.hasNextPage && (
              <Button
                size="md"
                kind="secondary"
                label={t("mobile:agent.older")}
                loading={runs.isFetchingNextPage}
                onPress={() => {
                  setFollowLatest(false);
                  anchor.current = 0;
                  void runs.fetchNextPage();
                }}
              />
            )}
            {visible.map((run) => (
              <View
                key={run.id}
                onLayout={
                  run.id === runId
                    ? (event) => {
                        if (!anchor.current && !followLatest) {
                          anchor.current = event.nativeEvent.layout.y;
                          scroll.current?.scrollTo({
                            y: anchor.current,
                            animated: false,
                          });
                        }
                      }
                    : undefined
                }
              >
                <AgentRunCard
                  run={run}
                  workspaceId={workspaceId}
                  owner={owner}
                />
              </View>
            ))}
          </ScrollView>
          <View
            style={{
              paddingHorizontal: inset,
              paddingTop: 8,
              paddingBottom: bottom,
              borderTopWidth: 1,
              borderColor: c.hairline,
            }}
          >
            {readOnly ? (
              <Txt tone="muted">{t("mobile:agent.readOnly")}</Txt>
            ) : config.data?.enabled ? (
              <AgentComposer
                followUp
                prompt={prompt}
                setPrompt={setPrompt}
                config={config.data}
                model={model}
                setModel={setModel}
                busy={action.busy}
                stop={
                  active
                    ? () =>
                        void action.run(() =>
                          api.cancelAgentRun(workspaceId, active.id),
                        )
                    : undefined
                }
                send={() => {
                  if (!prompt.trim() || action.busy) return;
                  void action.run(async () => {
                    await sendPrompt(prompt.trim(), model);
                    setPrompt("");
                    setFollowLatest(true);
                  });
                }}
              />
            ) : (
              <Txt tone="muted">{t("mobile:agent.unavailable")}</Txt>
            )}
          </View>
        </KeyboardAvoidingView>
      )}
    </Screen>
  );
}
