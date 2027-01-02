import { CodeHostingPanelSkeleton } from "@/components/project/code-hosting/code-hosting-panel-skeleton";
import { ConnectedRepositories } from "@/components/project/code-hosting/connected-repositories";
import { GiteaConnectedPanel } from "@/components/project/gitea-integration/gitea-connected-panel";
import { GiteaSetupPanel } from "@/components/project/gitea-integration/gitea-setup-panel";
import { IntegrationLoadError } from "@/components/project/integrations/panel/integration-load-error";
import useGiteaIntegrations from "@/hooks/queries/gitea-integration/use-gitea-integrations";

type GiteaIntegrationSettingsProps = {
  projectId: string;
};

export function GiteaIntegrationSettings({
  projectId,
}: GiteaIntegrationSettingsProps) {
  const {
    data: integrations,
    isLoading,
    error,
    refetch,
  } = useGiteaIntegrations(projectId);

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
        name: `${integration.repositoryOwner}/${integration.repositoryName}`,
        isActive: Boolean(integration.isActive),
        panel: (
          <GiteaConnectedPanel
            key={integration.id}
            projectId={projectId}
            integration={integration}
          />
        ),
      }))}
      renderSetup={(onConnected) => (
        <GiteaSetupPanel projectId={projectId} onConnected={onConnected} />
      )}
    />
  );
}
