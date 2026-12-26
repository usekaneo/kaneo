import {
  type ExternalActor,
  externalActor,
} from "../../../activity/external-actor";

export type GiteaWebhookSender = {
  login?: string;
  username?: string;
  avatar_url?: string;
} | null;

export function giteaActor(
  sender: GiteaWebhookSender | undefined,
): ExternalActor | undefined {
  return externalActor(
    sender?.login || sender?.username,
    sender?.avatar_url,
    "gitea",
  );
}
