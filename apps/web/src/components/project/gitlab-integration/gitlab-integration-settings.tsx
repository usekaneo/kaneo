import { CodeHostingPanelSkeleton } from "@/components/project/code-hosting/code-hosting-panel-skeleton";
import { ConnectedRepositories } from "@/components/project/code-hosting/connected-repositories";
import { GitlabConnectedPanel } from "@/components/project/gitlab-integration/gitlab-connected-panel";
import { GitlabSetupPanel } from "@/components/project/gitlab-integration/gitlab-setup-panel";
import { IntegrationLoadError } from "@/components/project/integrations/panel/integration-load-error";
import useGitlabIntegrations from "@/hooks/queries/gitlab-integration/use-gitlab-integrations";

type GitlabIntegrationSettingsProps = {
  projectId: string;
};

export function GitlabIntegrationSettings({
  projectId,
}: GitlabIntegrationSettingsProps) {
  const {
    data: integrations,
    isLoading,
    error,
    refetch,
  } = useGitlabIntegrations(projectId);

  if (isLoading) return <CodeHostingPanelSkeleton />;
  if (error && !integrations)
    return (
      <IntegrationLoadError
        message={error.message}
        onRetry={() => void refetch()}
      />
    );

  return (
    <ConnectedRepositories
      repositories={(integrations ?? []).map((integration) => ({
        id: integration.id,
        name: integration.projectPath,
        isActive: Boolean(integration.isActive),
        panel: (
          <GitlabConnectedPanel
            key={integration.id}
            projectId={projectId}
            integration={integration}
          />
        ),
      }))}
      renderSetup={(onConnected) => (
        <GitlabSetupPanel projectId={projectId} onConnected={onConnected} />
      )}
    />
  );
}
