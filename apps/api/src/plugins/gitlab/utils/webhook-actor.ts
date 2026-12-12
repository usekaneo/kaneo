import type { ExternalActor } from "../../../activity/external-actor";
import type { GitlabWebhookUser } from "./payload";

export function gitlabActor(
  user: GitlabWebhookUser | null | undefined,
): ExternalActor | undefined {
  const name = user?.username || user?.name;
  if (!name) return undefined;
  return { name, avatar: user?.avatar_url || null, source: "gitlab" };
}
