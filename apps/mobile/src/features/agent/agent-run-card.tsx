import { useQuery } from "@tanstack/react-query";
import { Sparkles } from "lucide-react-native";
import { useTranslation } from "react-i18next";
import { View } from "react-native";

import { ErrorState } from "@/components/screen";
import { Txt } from "@/components/text";
import type { AgentRun } from "@/lib/api/agent-types";
import { ApiError, userMessage } from "@/lib/api/client";
import { api } from "@/lib/api/endpoints";
import { useAction } from "@/lib/query";
import { useColors } from "@/theme";

import { AgentProposal } from "./agent-proposal";
import { agentKey } from "./queries";

export function AgentRunCard({
  run,
  workspaceId,
  owner,
}: {
  run: AgentRun;
  workspaceId: string;
  owner: boolean;
}) {
  const { t } = useTranslation(["mobile"]);
  const c = useColors();
  const action = useAction();
  const detail = useQuery({
    queryKey: [...agentKey(workspaceId), "run", run.id],
    queryFn: () => api.agentRun(workspaceId, run.id),
    enabled: run.status === "awaiting_review" || run.status === "completed",
    refetchInterval: owner ? false : 30_000,
    retry: false,
  });
  if (
    detail.error instanceof ApiError &&
    [403, 404].includes(detail.error.status ?? 0)
  )
    return null;
  return (
    <View style={{ gap: 14, paddingBottom: 22 }}>
      <View
        style={{
          backgroundColor: c.fill,
          borderRadius: 16,
          padding: 13,
          alignSelf: "flex-end",
          maxWidth: "92%",
        }}
      >
        <Txt>{run.prompt}</Txt>
      </View>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 7 }}>
        <Sparkles size={16} color={c.ink} />
        <Txt variant="bodySm" weight="semibold">
          {t("mobile:agent.title")}
        </Txt>
        <Txt variant="meta" tone="muted">
          {t(`mobile:agent.statuses.${run.status}`)}
        </Txt>
      </View>
      {run.response ? <Txt>{run.response}</Txt> : null}
      {detail.error && (
        <ErrorState
          message={userMessage(detail.error)}
          onRetry={detail.refetch}
        />
      )}
      {Boolean(detail.data?.proposals.length) && (
        <View style={{ gap: 8 }}>
          <Txt weight="semibold">{t("mobile:agent.proposals")}</Txt>
          {detail.data?.proposals.map((proposal) => (
            <AgentProposal
              key={proposal.id}
              proposal={proposal}
              workspaceId={workspaceId}
              busy={action.busy}
              review={
                owner
                  ? (operation) => {
                      void action.run(async () => {
                        if (operation === "undo")
                          return api.undoAgentProposal(
                            workspaceId,
                            proposal.id,
                          );
                        const result = await api.reviewAgentProposal(
                          workspaceId,
                          run.id,
                          proposal.id,
                          operation,
                        );
                        if (
                          operation === "apply" &&
                          result.results?.[0]?.status !== "applied"
                        )
                          throw new Error(t("mobile:agent.applyFailed"));
                        return result;
                      });
                    }
                  : undefined
              }
            />
          ))}
        </View>
      )}
    </View>
  );
}
