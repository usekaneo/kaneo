import {
  applyIssueText,
  type IssueTextEdit,
} from "../../sync/apply-issue-text";
import { findAllIntegrationsByGiteaRepo } from "../services/integration-lookup";
import type { GiteaWebhookRepository } from "../utils/webhook-repo";

type IssueEditedPayload = IssueTextEdit & {
  repository: GiteaWebhookRepository;
};

export async function handleGiteaIssueEdited(
  payload: IssueEditedPayload,
  integrationId?: string,
) {
  const { issue, repository, changes } = payload;

  if (!changes?.title && !changes?.body) {
    return;
  }

  const integrations = await findAllIntegrationsByGiteaRepo(
    repository,
    integrationId,
  );

  for (const integration of integrations) {
    await applyIssueText(integration, "gitea", issue, changes);
  }
}
