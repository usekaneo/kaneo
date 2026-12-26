import { applyIssueState } from "../../sync/apply-issue-state";
import { findAllIntegrationsByGiteaRepo } from "../services/integration-lookup";
import type { GiteaWebhookRepository } from "../utils/webhook-repo";
import { type GiteaWebhookSender, giteaActor } from "../utils/webhook-actor";

type IssueStateChangedPayload = {
  action: string;
  issue: {
    number: number;
    title: string;
    html_url: string;
    state?: string;
    updated_at?: string;
  };
  sender?: GiteaWebhookSender;
  repository: GiteaWebhookRepository;
};

export async function handleGiteaIssueStateChanged(
  payload: IssueStateChangedPayload,
  integrationId?: string,
) {
  if (payload.action !== "closed" && payload.action !== "reopened") {
    return;
  }

  const { issue, repository } = payload;

  const integrations = await findAllIntegrationsByGiteaRepo(
    repository,
    integrationId,
  );

  for (const integration of integrations) {
    await applyIssueState(
      integration,
      "gitea",
      payload.action,
      issue,
      giteaActor(payload.sender),
    );
  }
}
