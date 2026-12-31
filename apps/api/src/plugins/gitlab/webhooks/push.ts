import { applyBranchPush } from "../../sync/apply-branch-push";
import { pushedBranch } from "../../sync/pushed-branch";
import { findAllIntegrationsByGitlabProject } from "../services/integration-lookup";
import type { GitlabWebhookProject } from "../utils/payload";
import { gitlabActor } from "../utils/webhook-actor";

type PushPayload = {
  after?: string;
  ref: string;
  commits?: Array<{
    id: string;
    message: string;
    timestamp?: string;
    author?: { name?: string };
  }>;
  user_name?: string;
  user_username?: string;
  user_avatar?: string | null;
  project: GitlabWebhookProject;
};

export async function handleGitlabPush(
  payload: PushPayload,
  integrationId?: string,
) {
  const branch = pushedBranch(payload);
  if (!branch) return;

  const { project } = payload;
  const integrations = await findAllIntegrationsByGitlabProject(
    project,
    integrationId,
  );
  for (const integration of integrations) {
    if (!integration.project) continue;
    await applyBranchPush(integration, {
      provider: "gitlab",
      branch: branch.name,
      url: `${project.web_url}/-/tree/${branch.path}`,
      actor: gitlabActor({
        name: payload.user_name,
        username: payload.user_username,
        avatar_url: payload.user_avatar,
      }),
      commit: payload.commits?.at(-1),
    });
  }
}
