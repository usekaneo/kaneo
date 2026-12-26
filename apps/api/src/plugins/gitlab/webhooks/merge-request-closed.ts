import { closePullRequest } from "../../sync/close-pull-request";
import { findAllIntegrationsByGitlabProject } from "../services/integration-lookup";
import type { GitlabWebhookProject, GitlabWebhookUser } from "../utils/payload";
import { gitlabActor } from "../utils/webhook-actor";

type MergeRequestClosedPayload = {
  object_attributes: {
    iid: number;
    title: string;
    url: string;
    state: string;
    action?: string;
    source_branch?: string;
  };
  user?: GitlabWebhookUser | null;
  project: GitlabWebhookProject;
};

export async function handleGitlabMergeRequestClosed(
  payload: MergeRequestClosedPayload,
  integrationId?: string,
) {
  const mergeRequest = payload.object_attributes;
  const { project } = payload;
  const merged = mergeRequest.action === "merge";

  const integrations = await findAllIntegrationsByGitlabProject(
    project,
    integrationId,
  );

  await closePullRequest(integrations, {
    provider: "gitlab",
    number: mergeRequest.iid,
    merged,
    actor: gitlabActor(payload.user),
  });
}
