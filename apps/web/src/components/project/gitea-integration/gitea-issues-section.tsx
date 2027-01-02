import { ImportIcon } from "lucide-react";
import { useTranslation } from "react-i18next";
import { ImportIssuesSection } from "@/components/project/code-hosting/import-issues-section";
import importGiteaIssues from "@/fetchers/gitea-integration/import-gitea-issues";
import { useImportIssues } from "@/hooks/mutations/import/use-import-issues";
import { useWorkspacePermission } from "@/hooks/use-workspace-permission";
import { toast } from "@/lib/toast";

type GiteaIssuesSectionProps = {
  projectId: string;
  integrationId: string;
  isConnected: boolean;
  verified: boolean;
  checking: boolean;
};

export function GiteaIssuesSection({
  projectId,
  integrationId,
  isConnected,
  verified,
  checking,
}: GiteaIssuesSectionProps) {
  const { t } = useTranslation();
  const { canCreateTasks, canUpdateTasks, workspace } =
    useWorkspacePermission();
  const { mutateAsync: importIssues, isPending } = useImportIssues(
    importGiteaIssues,
    workspace?.id,
  );
  const hasImportPermission = canCreateTasks() && canUpdateTasks();
  const canImport = hasImportPermission && isConnected && verified;

  const handleImport = async () => {
    if (!canImport) return;
    try {
      const result = await importIssues({ projectId, integrationId });
      if (result.errors?.length) {
        toast.warning(t("settings:giteaIntegration.toast.importError"), {
          description: result.errors[0],
        });
        return;
      }
      toast.success(t("settings:giteaIntegration.toast.issuesImported"), {
        icon: ImportIcon,
      });
    } catch (error) {
      toast.error(
        error instanceof Error
          ? error.message
          : t("settings:giteaIntegration.toast.importError"),
      );
    }
  };

  return (
    <ImportIssuesSection
      description={t("settings:giteaIntegration.importSectionHint")}
      actionLabel={t("settings:codeHosting.importIssues")}
      pending={isPending}
      disabled={!canImport}
      hint={
        canImport || (checking && hasImportPermission && isConnected)
          ? null
          : !hasImportPermission
            ? t("settings:gitlabIntegration.importPermissionHint")
            : isConnected
              ? t("settings:giteaIntegration.importDisabledHint")
              : t("settings:codeHosting.importNeedsReconnect")
      }
      onImport={handleImport}
    />
  );
}
