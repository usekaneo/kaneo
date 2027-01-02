import { selectRepositoryIntegration } from "../../integrations/repositories/select-repository-integration";
import { describeGiteaIntegration } from "../describe-integration";

async function getGiteaIntegration(
  projectId: string,
  includeWebhookSecret = false,
  integrationId?: string,
) {
  const integration = await selectRepositoryIntegration(
    projectId,
    "gitea",
    integrationId,
  );
  return integration
    ? describeGiteaIntegration(integration, includeWebhookSecret)
    : null;
}

export default getGiteaIntegration;
