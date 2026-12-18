import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Button } from "@/components/ui/button";
import { Spinner } from "@/components/ui/spinner";
import useCancelAgentRun from "@/hooks/mutations/agent/use-cancel-agent-run";
import useSendAgentPrompt from "@/hooks/mutations/agent/use-send-agent-prompt";
import useAgentConversationRuns from "@/hooks/queries/agent/use-agent-conversation-runs";
import useAgentRun from "@/hooks/queries/agent/use-agent-run";
import { isAgentRunActive } from "@/lib/agent-run-status";
import { toast } from "@/lib/toast";
import { AgentComposer } from "./agent-composer";
import { AgentModelPicker } from "./agent-model-picker";
import { AgentThread } from "./agent-thread";
import { AgentUnavailable } from "./agent-unavailable";
import { AutomationConversationLink } from "./automation/automation-conversation-link";
import { getAgentErrorKey } from "./get-agent-error-key";
import { isAgentAccessDenied } from "./is-agent-access-denied";
import { useAgentAttachments } from "./use-agent-attachments";
import { useAgentConversationAccess } from "./use-agent-conversation-access";

type AgentConversationViewProps = {
  workspaceId: string;
  conversationId: string;
  runId?: string;
  enabled: boolean;
};

export function AgentConversationView({
  workspaceId,
  conversationId,
  runId,
  enabled,
}: AgentConversationViewProps) {
  const { t } = useTranslation();
  const [draft, setDraft] = useState("");
  const attachments = useAgentAttachments(workspaceId);
  const { conversation, isOwner, query } = useAgentConversationAccess(
    workspaceId,
    conversationId,
    true,
  );
  const readOnly = !isOwner;
  const runs = useAgentConversationRuns(
    workspaceId,
    conversation?.id,
    readOnly,
  );
  const accessDenied = isAgentAccessDenied(runs.error);
  const latest = accessDenied ? undefined : runs.data?.at(-1);
  const latestId = latest?.id;
  const { data: latestRun } = useAgentRun(workspaceId, latestId, readOnly);
  const latestStatus = latestRun?.status ?? latest?.status;
  const running = latestStatus ? isAgentRunActive(latestStatus) : false;
  const send = useSendAgentPrompt(workspaceId);
  const cancel = useCancelAgentRun(workspaceId);

  if (!conversation || accessDenied) {
    return (
      <div className="flex h-full flex-col items-center justify-center gap-3 p-4">
        {query.isPending ? (
          <Spinner aria-label={t("common:empty.loading")} className="size-4" />
        ) : (
          <>
            <p role="alert" className="text-destructive-foreground text-sm">
              {t("agent:thread.loadError")}
            </p>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => {
                void query.refetch();
                if (conversation) void runs.refetch();
              }}
            >
              {t("common:error.tryAgain")}
            </Button>
          </>
        )}
      </div>
    );
  }

  const handleSubmit = async (prompt: string) => {
    try {
      await send.mutateAsync({
        conversationId,
        prompt,
        attachments: attachments.toRunInput(),
      });
      setDraft("");
      attachments.clear();
    } catch (error) {
      toast.error(t(getAgentErrorKey(error)));
    }
  };

  return (
    <div className="mx-auto flex h-full w-full max-w-3xl flex-col">
      <AgentThread
        workspaceId={workspaceId}
        runs={runs.data ?? []}
        isLoading={runs.isPending}
        isError={runs.isError}
        hasOlder={runs.hasNextPage}
        isLoadingOlder={runs.isFetching}
        onLoadOlder={() => void runs.fetchNextPage()}
        onRetry={() =>
          void (runs.isFetchNextPageError
            ? runs.fetchNextPage()
            : runs.refetch())
        }
        readOnly={readOnly}
        focusRunId={runId}
      />
      {conversation.automationId ? (
        <div className="shrink-0 px-4 pb-4">
          <AutomationConversationLink
            workspaceId={workspaceId}
            automationId={conversation.automationId}
            conversationId={conversationId}
            runId={runId ?? latestId}
          />
        </div>
      ) : !readOnly ? (
        <div className="shrink-0 px-4 pb-4">
          {enabled ? (
            <AgentComposer
              value={draft}
              onValueChange={setDraft}
              attachments={attachments}
              onSubmit={(prompt) => void handleSubmit(prompt)}
              onStop={() =>
                latestId &&
                cancel.mutate(latestId, {
                  onError: (error) => toast.error(t(getAgentErrorKey(error))),
                })
              }
              placeholder={t("agent:composer.followUp")}
              running={running}
              sending={send.isPending}
              stopping={cancel.isPending}
              disabled={runs.isPending}
              modelPicker={<AgentModelPicker workspaceId={workspaceId} />}
              mentionScope={{
                workspaceId,
                ...(conversation?.projectId
                  ? { projectId: conversation.projectId }
                  : {}),
              }}
            />
          ) : (
            <AgentUnavailable />
          )}
        </div>
      ) : null}
    </div>
  );
}
