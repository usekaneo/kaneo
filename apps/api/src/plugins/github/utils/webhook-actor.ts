import type { ExternalActor } from "../../../activity/external-actor";

export type GitHubWebhookSender = {
  login: string;
  avatar_url?: string;
} | null;

export function githubActor(
  sender: GitHubWebhookSender | undefined,
): ExternalActor | undefined {
  if (!sender?.login) return undefined;
  return {
    name: sender.login,
    avatar: sender.avatar_url || null,
    source: "github",
  };
}
