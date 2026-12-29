import { HTTPException } from "hono/http-exception";
import type { GitHubConfig } from "../plugins/github/config";
import { getVerifiedInstallationOctokit } from "../plugins/github/utils/github-app";
import { isGithubAppSetByEnv } from "./is-github-app-set-by-env";

/** A connection made through a removed App can't resume; it must reconnect. */
export async function assertInstallationUsable(config: GitHubConfig) {
  if (isGithubAppSetByEnv()) return;
  try {
    await getVerifiedInstallationOctokit(config);
  } catch {
    throw new HTTPException(409, {
      message: "Reconnect this repository to resume syncing.",
    });
  }
}
