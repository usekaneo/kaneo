import { listRepositoryIntegrations } from "../../integrations/repositories/list-repository-integrations";
import { describeGithubIntegration } from "../describe-integration";

export async function listGithubIntegrations(projectId: string) {
  return Promise.all(
    (await listRepositoryIntegrations(projectId, "github")).map(
      describeGithubIntegration,
    ),
  );
}
