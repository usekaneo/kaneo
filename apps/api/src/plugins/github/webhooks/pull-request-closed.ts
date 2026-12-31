import {
  closePullRequest,
  type PullRequestClosed,
} from "../../sync/close-pull-request";
import { findAllIntegrationsByRepo } from "../services/task-service";
import { type GitHubWebhookSender, githubActor } from "../utils/webhook-actor";

type PRClosedPayload = PullRequestClosed & {
  sender?: GitHubWebhookSender;
  installation?: { id: number };
  repository: {
    id: number;
    owner: { login: string };
    name: string;
  };
};

export async function handlePullRequestClosed(payload: PRClosedPayload) {
  const { pull_request } = payload;

  const integrations = await findAllIntegrationsByRepo(payload);

  await closePullRequest(integrations, {
    provider: "github",
    number: pull_request.number,
    merged: pull_request.merged,
    mergedAt: pull_request.merged_at,
    actor: githubActor(payload.sender),
  });
}
