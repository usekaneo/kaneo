import { CodeHostingPanelSkeleton } from "@/components/project/code-hosting/code-hosting-panel-skeleton";
import { ConnectedRepositories } from "@/components/project/code-hosting/connected-repositories";
import { GithubConnectedPanel } from "@/components/project/github-integration/github-connected-panel";
import { GithubSetupPanel } from "@/components/project/github-integration/github-setup-panel";
import { useGithubAppInfo } from "@/components/project/github-integration/use-github-app-info";
import { IntegrationLoadError } from "@/components/project/integrations/panel/integration-load-error";
import useGithubIntegrations from "@/hooks/queries/github-integration/use-github-integrations";

type GitHubIntegrationSettingsProps = {
  projectId: string;
};

export function GitHubIntegrationSettings({
  projectId,
}: GitHubIntegrationSettingsProps) {
  const {
    data: integrations,
    isLoading,
    error,
    refetch,
  } = useGithubIntegrations(projectId);
  const { data: appInfo } = useGithubAppInfo();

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
          <GithubConnectedPanel
            key={integration.id}
            projectId={projectId}
            integration={integration}
            appInfo={appInfo}
          />
        ),
      }))}
      renderSetup={(onConnected) => (
        <GithubSetupPanel
          projectId={projectId}
          appInfo={appInfo}
          onConnected={onConnected}
        />
      )}
    />
  );
}
