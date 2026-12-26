import { applyBranchPush } from "../../sync/apply-branch-push";
import { pushedBranch } from "../../sync/pushed-branch";
import { findAllIntegrationsByRepo } from "../services/task-service";
import { type GitHubWebhookSender, githubActor } from "../utils/webhook-actor";

type PushPayload = {
  after?: string;
  ref: string;
  head_commit?: {
    id: string;
    message: string;
    author?: { name: string };
    timestamp: string;
  } | null;
  sender?: GitHubWebhookSender;
  installation?: { id: number };
  repository: {
    id: number;
    owner: { login: string } | null;
    name: string;
    html_url: string;
  };
};

export async function handlePush(payload: PushPayload) {
  const branch = pushedBranch(payload);
  if (!branch) return;

  const integrations = await findAllIntegrationsByRepo(payload);
  for (const integration of integrations) {
    if (!integration.project) continue;
    const matched = await applyBranchPush(integration, {
      provider: "github",
      branch: branch.name,
      url: `${payload.repository.html_url}/tree/${branch.path}`,
      actor: githubActor(payload.sender),
      commit: payload.head_commit ?? undefined,
    });
    if (matched) return;
  }
}
