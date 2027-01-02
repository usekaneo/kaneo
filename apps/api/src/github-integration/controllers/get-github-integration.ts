import { selectRepositoryIntegration } from "../../integrations/repositories/select-repository-integration";
import { describeGithubIntegration } from "../describe-integration";

async function getGithubIntegration(projectId: string, integrationId?: string) {
  const integration = await selectRepositoryIntegration(
    projectId,
    "github",
    integrationId,
  );
  return integration ? describeGithubIntegration(integration) : null;
}

export default getGithubIntegration;
