import { ImportIcon } from "lucide-react";
import { useTranslation } from "react-i18next";
import { ImportIssuesSection } from "@/components/project/code-hosting/import-issues-section";
import importGitlabIssues from "@/fetchers/gitlab-integration/import-gitlab-issues";
import { useImportIssues } from "@/hooks/mutations/import/use-import-issues";
import { useWorkspacePermission } from "@/hooks/use-workspace-permission";
import { toast } from "@/lib/toast";

type GitlabIssuesSectionProps = {
  projectId: string;
  integrationId: string;
  isConnected: boolean;
};

export function GitlabIssuesSection({
  projectId,
  integrationId,
  isConnected,
}: GitlabIssuesSectionProps) {
  const { t } = useTranslation();
  const { canCreateTasks, canUpdateTasks, workspace } =
    useWorkspacePermission();
  const { mutateAsync: importIssues, isPending } = useImportIssues(
    importGitlabIssues,
    workspace?.id,
  );
  const hasImportPermission = canCreateTasks() && canUpdateTasks();
  const canImport = hasImportPermission && isConnected;

  const handleImport = async () => {
    if (!canImport) return;
    try {
      const result = await importIssues({ projectId, integrationId });
      if (result.errors?.length) {
        toast.warning(t("settings:gitlabIntegration.toast.importError"), {
          description: result.errors[0],
        });
        return;
      }
      toast.success(t("settings:gitlabIntegration.toast.issuesImported"), {
        icon: ImportIcon,
      });
    } catch (error) {
      toast.error(
        error instanceof Error
          ? error.message
          : t("settings:gitlabIntegration.toast.importError"),
      );
    }
  };

  return (
    <ImportIssuesSection
      description={t("settings:gitlabIntegration.importSectionHint")}
      actionLabel={t("settings:codeHosting.importIssues")}
      pending={isPending}
      disabled={!canImport}
      hint={
        canImport
          ? null
          : hasImportPermission
            ? t("settings:codeHosting.importNeedsReconnect")
            : t("settings:gitlabIntegration.importPermissionHint")
      }
      onImport={handleImport}
    />
  );
}
