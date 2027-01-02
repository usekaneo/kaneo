import {
  listRepositoryIntegrations,
  type RepositoryProvider,
} from "./list-repository-integrations";

/** For reads: the requested repository, or the first connected one. */
export async function selectRepositoryIntegration(
  projectId: string,
  provider: RepositoryProvider,
  integrationId?: string,
) {
  const connected = await listRepositoryIntegrations(projectId, provider);
  return integrationId
    ? connected.find((row) => row.id === integrationId)
    : connected[0];
}
