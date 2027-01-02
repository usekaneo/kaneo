import { selectRepositoryIntegration } from "../../integrations/repositories/select-repository-integration";
import { describeGitlabIntegration } from "../describe-integration";

async function getGitlabIntegration(
  projectId: string,
  includeSecrets = false,
  integrationId?: string,
) {
  const integration = await selectRepositoryIntegration(
    projectId,
    "gitlab",
    integrationId,
  );
  return integration
    ? describeGitlabIntegration(integration, includeSecrets)
    : null;
}

export default getGitlabIntegration;
