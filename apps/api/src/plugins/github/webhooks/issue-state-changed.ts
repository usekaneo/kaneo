import { applyIssueState } from "../../sync/apply-issue-state";
import { findAllIntegrationsByRepo } from "../services/task-service";
import { type GitHubWebhookSender, githubActor } from "../utils/webhook-actor";

type IssueStateChangedPayload = {
  action: string;
  issue: {
    number: number;
    title: string;
    html_url: string;
    state: string;
    updated_at?: string;
  };
  sender?: GitHubWebhookSender;
  installation?: { id: number };
  repository: {
    id: number;
    owner: { login: string };
    name: string;
    full_name: string;
  };
};

export async function handleIssueStateChanged(
  payload: IssueStateChangedPayload,
) {
  if (payload.action !== "closed" && payload.action !== "reopened") return;
  const { issue } = payload;

  const integrations = await findAllIntegrationsByRepo(payload);

  for (const integration of integrations) {
    await applyIssueState(
      integration,
      "github",
      payload.action,
      issue,
      githubActor(payload.sender),
    );
  }
}
