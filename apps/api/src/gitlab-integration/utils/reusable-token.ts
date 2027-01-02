import { HTTPException } from "hono/http-exception";
import {
  type GitlabConfig,
  normalizeGitlabBaseUrl,
} from "../../plugins/gitlab/config";

/**
 * Picks a saved token for another connection. A token is only ever sent to the
 * instance it was entered for.
 */
export function reusableGitlabToken(
  connected: Array<{ config: string }>,
  baseUrl: string,
) {
  let hasToken = false;
  for (const { config: saved } of connected) {
    try {
      const config = JSON.parse(saved) as Partial<GitlabConfig>;
      if (!config.accessToken) continue;
      hasToken = true;
      if (normalizeGitlabBaseUrl(config.baseUrl ?? "") === baseUrl)
        return config.accessToken;
    } catch {
      // Unreadable settings cannot authorize reusing a token.
    }
  }
  if (hasToken)
    throw new HTTPException(400, {
      message: "Enter a new access token when changing the GitLab URL",
    });
  return "";
}
