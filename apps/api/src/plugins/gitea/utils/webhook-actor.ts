import type { ExternalActor } from "../../../activity/external-actor";

export type GiteaWebhookSender = {
  login?: string;
  username?: string;
  avatar_url?: string;
} | null;

export function giteaActor(
  sender: GiteaWebhookSender | undefined,
): ExternalActor | undefined {
  const name = sender?.login || sender?.username;
  if (!name) return undefined;
  return { name, avatar: sender?.avatar_url || null, source: "gitea" };
}
