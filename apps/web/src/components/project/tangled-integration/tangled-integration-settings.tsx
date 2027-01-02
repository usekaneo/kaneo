import { useTranslation } from "react-i18next";
import { ConnectedRepositories } from "@/components/project/code-hosting/connected-repositories";
import { DeliveryPanelSkeleton } from "@/components/project/integrations/delivery-panel/delivery-panel-skeleton";
import { Button } from "@/components/ui/button";
import { useTangledConnections } from "@/hooks/queries/tangled-integration/use-tangled-connections";
import { useWorkspacePermission } from "@/hooks/use-workspace-permission";
import { TangledConnectionForm } from "./tangled-connection-form";

export function TangledIntegrationSettings({
  projectId,
}: {
  projectId: string;
}) {
  const { t } = useTranslation();
  const { canManageSettings } = useWorkspacePermission();
  const query = useTangledConnections(projectId);

  if (query.isLoading) return <DeliveryPanelSkeleton />;
  if (query.isError)
    return (
      <div role="alert">
        <p>{t("settings:tangledIntegration.loadError")}</p>
        <Button type="button" onClick={() => void query.refetch()}>
          {t("settings:tangledIntegration.retry")}
        </Button>
      </div>
    );

  return (
    <ConnectedRepositories
      canAdd={canManageSettings()}
      repositories={(query.data ?? []).map((integration) => ({
        id: integration.integrationId,
        name: integration.repositoryUrl,
        isActive: integration.isActive,
        panel: (
          <TangledConnectionForm
            key={integration.integrationId}
            projectId={projectId}
            integration={integration}
          />
        ),
      }))}
      renderSetup={(onConnected) => (
        <TangledConnectionForm
          projectId={projectId}
          onConnected={onConnected}
        />
      )}
    />
  );
}
