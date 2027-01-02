import { listRepositoryIntegrations } from "../../integrations/repositories/list-repository-integrations";
import { describeGitlabIntegration } from "../describe-integration";

export async function listGitlabIntegrations(
  projectId: string,
  includeSecrets: boolean,
) {
  const integrations = await listRepositoryIntegrations(projectId, "gitlab");
  return integrations.map((integration) =>
    describeGitlabIntegration(integration, includeSecrets),
  );
}
