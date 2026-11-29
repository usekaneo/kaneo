import { Link } from "@tanstack/react-router";
import { useTranslation } from "react-i18next";
import { Button } from "@/components/ui/button";
import useAutomation from "@/hooks/queries/agent-automation/use-automation";
import { isAgentAccessDenied } from "../is-agent-access-denied";

type AutomationConversationLinkProps = {
  workspaceId: string;
  automationId: string;
  conversationId: string;
  runId?: string;
};

export function AutomationConversationLink({
  workspaceId,
  automationId,
  conversationId,
  runId,
}: AutomationConversationLinkProps) {
  const { t } = useTranslation();
  const { data: automation, error } = useAutomation(workspaceId, automationId);
  const canOpen =
    automation?.conversationId === conversationId &&
    automation.prompt !== null &&
    !isAgentAccessDenied(error);

  return (
    <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-border px-3 py-2">
      <p className="text-muted-foreground text-sm">
        {t("agent:automations.conversationLabel")}
      </p>
      {canOpen && (
        <Button
          variant="outline"
          size="sm"
          render={
            <Link
              to="/dashboard/workspace/$workspaceId/agent/automations/$automationId"
              params={{ workspaceId, automationId }}
              search={runId ? { runId } : {}}
            />
          }
        >
          {t("agent:automations.openAutomation")}
        </Button>
      )}
    </div>
  );
}
