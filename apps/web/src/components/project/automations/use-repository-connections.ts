import {
  REPOSITORY_PROVIDERS,
  type RepositoryProvider,
} from "@/components/project/automations/repository-providers";
import type { IntegrationStatus } from "@/components/project/integrations/get-integration-status";
import { useRepositoryStatuses } from "@/components/project/integrations/use-repository-statuses";

export type RepositoryConnection = RepositoryProvider & {
  status: IntegrationStatus;
};

export function useRepositoryConnections(
  projectId: string,
): RepositoryConnection[] {
  const { statuses } = useRepositoryStatuses(projectId);

  return REPOSITORY_PROVIDERS.map((provider) => ({
    ...provider,
    status: statuses[provider.id],
  }));
}
