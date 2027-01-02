import { listRepositoryIntegrations } from "../../integrations/repositories/list-repository-integrations";
import { describeGiteaIntegration } from "../describe-integration";

export async function listGiteaIntegrations(
  projectId: string,
  includeWebhookSecret: boolean,
) {
  const integrations = await listRepositoryIntegrations(projectId, "gitea");
  return integrations.map((integration) =>
    describeGiteaIntegration(integration, includeWebhookSecret),
  );
}
