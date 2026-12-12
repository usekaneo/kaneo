import {
  type ExternalActor,
  externalActor,
} from "../../../activity/external-actor";
import type { GitlabWebhookUser } from "./payload";

export function gitlabActor(
  user: GitlabWebhookUser | null | undefined,
): ExternalActor | undefined {
  return externalActor(
    user?.username || user?.name,
    user?.avatar_url,
    "gitlab",
  );
}
