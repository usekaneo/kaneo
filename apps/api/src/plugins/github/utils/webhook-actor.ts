import {
  type ExternalActor,
  externalActor,
} from "../../../activity/external-actor";

export type GitHubWebhookSender = {
  login: string;
  avatar_url?: string;
} | null;

export function githubActor(
  sender: GitHubWebhookSender | undefined,
): ExternalActor | undefined {
  return externalActor(sender?.login, sender?.avatar_url, "github");
}
