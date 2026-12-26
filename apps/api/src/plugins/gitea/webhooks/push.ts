import { applyBranchPush } from "../../sync/apply-branch-push";
import { pushedBranch } from "../../sync/pushed-branch";
import { findAllIntegrationsByGiteaRepo } from "../services/integration-lookup";
import { type GiteaWebhookSender, giteaActor } from "../utils/webhook-actor";
import type { GiteaWebhookRepository } from "../utils/webhook-repo";

type PushPayload = {
  after?: string;
  ref: string;
  head_commit?: {
    id: string;
    message: string;
    author?: { name: string };
    timestamp: string;
  };
  commits?: Array<{
    id: string;
    message: string;
    author?: { name: string; username?: string };
    timestamp?: string;
  }>;
  sender?: GiteaWebhookSender;
  repository: GiteaWebhookRepository;
};

export async function handleGiteaPush(
  payload: PushPayload,
  integrationId?: string,
) {
  const branch = pushedBranch(payload);
  if (!branch) return;

  const { repository } = payload;
  const integrations = await findAllIntegrationsByGiteaRepo(
    repository,
    integrationId,
  );
  for (const integration of integrations) {
    if (!integration.project) continue;
    await applyBranchPush(integration, {
      provider: "gitea",
      branch: branch.name,
      url: `${repository.html_url}/src/branch/${branch.path}`,
      actor: giteaActor(payload.sender),
      commit: payload.head_commit ?? payload.commits?.at(-1),
    });
  }
}
