import { router, useLocalSearchParams } from "expo-router";
import { ChevronRight, Sparkles } from "lucide-react-native";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { ScrollView, View } from "react-native";

import {
  ErrorState,
  Loading,
  Screen,
  TopBar,
  useBottomInset,
} from "@/components/screen";
import { Txt } from "@/components/text";
import { Button, Touch } from "@/components/ui";
import { AgentComposer } from "@/features/agent/agent-composer";
import { useAgentConfig } from "@/features/agent/queries";
import { useAgentPages } from "@/features/agent/use-agent-pages";
import { useSendPrompt } from "@/features/agent/use-send-prompt";
import { api } from "@/lib/api/endpoints";
import { userMessage } from "@/lib/api/client";
import { useAction } from "@/lib/query";
import { useSession } from "@/lib/session";
import { inset, useColors } from "@/theme";

export default function AgentHomeScreen() {
  const { workspaceId } = useLocalSearchParams<{ workspaceId: string }>();
  const { t } = useTranslation(["mobile"]);
  const c = useColors();
  const bottom = useBottomInset(18);
  const session = useSession();
  const allowed = Boolean(workspaceId) && session?.credentialType === "bearer";
  const config = useAgentConfig(workspaceId);
  const recent = useAgentPages(
    workspaceId,
    "recent",
    (offset) => api.recentAgentRuns(workspaceId, offset),
    true,
    allowed,
  );
  const action = useAction();
  const sendPrompt = useSendPrompt(workspaceId);
  const [prompt, setPrompt] = useState("");
  const [model, setModel] = useState<string>();

  return (
    <Screen>
      <TopBar>
        <Txt weight="semibold">{t("mobile:agent.title")}</Txt>
      </TopBar>
      <ScrollView
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={{
          paddingHorizontal: inset,
          paddingTop: 30,
          paddingBottom: bottom,
          gap: 28,
        }}
      >
        <View style={{ gap: 14 }}>
          <Sparkles size={23} color={c.ink} />
          <Txt variant="title">{t("mobile:agent.welcome")}</Txt>
          {allowed && config.isPending ? (
            <Loading />
          ) : config.error ? (
            <ErrorState
              message={userMessage(config.error)}
              onRetry={config.refetch}
            />
          ) : allowed && config.data?.enabled ? (
            <AgentComposer
              prompt={prompt}
              setPrompt={setPrompt}
              config={config.data}
              model={model}
              setModel={setModel}
              busy={action.busy}
              send={() => {
                if (!prompt.trim() || action.busy) return;
                void action.run(async () => {
                  const run = await sendPrompt(prompt.trim(), model);
                  setPrompt("");
                  router.push({
                    pathname: "/agent/[conversationId]",
                    params: { workspaceId, conversationId: run.conversationId },
                  });
                });
              }}
            />
          ) : (
            <Txt tone="muted">{t("mobile:agent.unavailable")}</Txt>
          )}
        </View>
        {allowed && config.data?.enabled && (
          <View style={{ gap: 10 }}>
            <Txt weight="semibold">{t("mobile:agent.examples")}</Txt>
            <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
              {(["exampleRisk", "exampleTriage", "exampleReport"] as const).map(
                (key) => (
                  <Touch
                    key={key}
                    accessibilityRole="button"
                    disabled={action.busy}
                    onPress={() => setPrompt(t(`mobile:agent.${key}`))}
                    style={{
                      borderWidth: 1,
                      borderColor: c.hairline,
                      backgroundColor: c.surface,
                      borderRadius: 12,
                      paddingHorizontal: 10,
                      minHeight: 40,
                      justifyContent: "center",
                    }}
                  >
                    <Txt variant="bodySm">{t(`mobile:agent.${key}`)}</Txt>
                  </Touch>
                ),
              )}
            </View>
          </View>
        )}
        {allowed && (
          <View style={{ gap: 10 }}>
            <Txt weight="semibold">{t("mobile:agent.recent")}</Txt>
            {recent.isPending ? (
              <Loading />
            ) : recent.error ? (
              <ErrorState
                message={userMessage(recent.error)}
                onRetry={recent.refetch}
              />
            ) : recent.items.length === 0 ? (
              <Txt tone="muted">{t("mobile:agent.empty")}</Txt>
            ) : (
              <View
                style={{
                  backgroundColor: c.surface,
                  borderRadius: 14,
                  borderWidth: 1,
                  borderColor: c.hairline,
                }}
              >
                {recent.items.map((run, index) => (
                  <Touch
                    key={run.id}
                    accessibilityRole="button"
                    onPress={() =>
                      router.push({
                        pathname: "/agent/[conversationId]",
                        params: {
                          workspaceId,
                          conversationId: run.conversationId,
                          runId: run.id,
                        },
                      })
                    }
                    style={{
                      padding: 13,
                      flexDirection: "row",
                      alignItems: "center",
                      gap: 10,
                      borderTopWidth: index ? 1 : 0,
                      borderColor: c.hairline,
                    }}
                  >
                    <View style={{ flex: 1, gap: 4 }}>
                      <Txt numberOfLines={2}>{run.prompt}</Txt>
                      <Txt variant="meta" tone="muted">
                        {t(`mobile:agent.statuses.${run.status}`)}
                        {run.shared ? ` · ${t("mobile:agent.shared")}` : ""}
                      </Txt>
                    </View>
                    <ChevronRight size={16} color={c.muted} />
                  </Touch>
                ))}
              </View>
            )}
            {recent.hasNextPage && (
              <Button
                kind="secondary"
                label={t("mobile:agent.older")}
                loading={recent.isFetchingNextPage}
                onPress={() => void recent.fetchNextPage()}
              />
            )}
          </View>
        )}
      </ScrollView>
    </Screen>
  );
}
