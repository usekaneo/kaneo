import {
  openPullRequest,
  type PullRequestOpened,
} from "../../sync/open-pull-request";
import { findAllIntegrationsByRepo } from "../services/task-service";
import { type GitHubWebhookSender, githubActor } from "../utils/webhook-actor";

type PROpenedPayload = PullRequestOpened & {
  sender?: GitHubWebhookSender;
  installation?: { id: number };
  repository: {
    id: number;
    owner: { login: string };
    name: string;
  };
};

export async function handlePullRequestOpened(payload: PROpenedPayload) {
  const { repository } = payload;

  const integrations = await findAllIntegrationsByRepo(payload);

  await openPullRequest(integrations, payload, {
    provider: "github",
    repositoryUrl: `https://github.com/${repository.owner.login}/${repository.name}`,
    actor: githubActor(payload.sender),
  });
}
