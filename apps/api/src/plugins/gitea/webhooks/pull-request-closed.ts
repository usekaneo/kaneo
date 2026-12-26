import {
  closePullRequest,
  type PullRequestClosed,
} from "../../sync/close-pull-request";
import { findAllIntegrationsByGiteaRepo } from "../services/integration-lookup";
import { type GiteaWebhookSender, giteaActor } from "../utils/webhook-actor";
import type { GiteaWebhookRepository } from "../utils/webhook-repo";

type PRClosedPayload = PullRequestClosed & {
  sender?: GiteaWebhookSender;
  repository: GiteaWebhookRepository;
};

export async function handleGiteaPullRequestClosed(
  payload: PRClosedPayload,
  integrationId?: string,
) {
  const { pull_request, repository } = payload;

  const integrations = await findAllIntegrationsByGiteaRepo(
    repository,
    integrationId,
  );

  await closePullRequest(integrations, {
    provider: "gitea",
    number: pull_request.number,
    merged: pull_request.merged,
    mergedAt: pull_request.merged_at,
    actor: giteaActor(payload.sender),
  });
}
