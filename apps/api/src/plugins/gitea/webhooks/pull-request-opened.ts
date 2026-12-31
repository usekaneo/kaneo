import {
  openPullRequest,
  type PullRequestOpened,
} from "../../sync/open-pull-request";
import { findAllIntegrationsByGiteaRepo } from "../services/integration-lookup";
import { type GiteaWebhookSender, giteaActor } from "../utils/webhook-actor";
import type { GiteaWebhookRepository } from "../utils/webhook-repo";

type PROpenedPayload = PullRequestOpened & {
  sender?: GiteaWebhookSender;
  repository: GiteaWebhookRepository;
};

export async function handleGiteaPullRequestOpened(
  payload: PROpenedPayload,
  integrationId?: string,
) {
  const { repository } = payload;

  const integrations = await findAllIntegrationsByGiteaRepo(
    repository,
    integrationId,
  );

  await openPullRequest(integrations, payload, {
    provider: "gitea",
    repositoryUrl: repository.html_url,
    actor: giteaActor(payload.sender),
  });
}
