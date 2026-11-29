import useAutomation from "@/hooks/queries/agent-automation/use-automation";
import { isAgentAccessDenied } from "../is-agent-access-denied";
import { AutomationDetail } from "./automation-detail";
import { AutomationPageState } from "./automation-page-state";

type AutomationDetailPageProps = {
  workspaceId: string;
  automationId: string;
  runId: string | undefined;
};

export function AutomationDetailPage({
  workspaceId,
  automationId,
  runId,
}: AutomationDetailPageProps) {
  const {
    data: automation,
    error,
    isPending,
    isError,
    refetch,
  } = useAutomation(workspaceId, automationId);
  if (!automation || isAgentAccessDenied(error))
    return (
      <AutomationPageState
        workspaceId={workspaceId}
        loading={isPending}
        failed={isError}
        onRetry={() => void refetch()}
      />
    );
  return (
    <AutomationDetail
      key={`${workspaceId}:${automation.id}`}
      workspaceId={workspaceId}
      automation={automation}
      runId={runId}
    />
  );
}
