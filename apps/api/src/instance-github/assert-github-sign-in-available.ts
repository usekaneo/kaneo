import { APIError } from "better-auth/api";
import { isGithubSsoConfigured } from "../utils/github-sso-env";
import { isGithubAppSetByEnv } from "./is-github-app-set-by-env";
import { readSavedGithubApp } from "./read-saved-github-app";

/**
 * Refuse GitHub sign-in while the saved App is for repositories only. Hiding
 * the button is not enough: with open registration, anyone with a GitHub
 * account could join. Reads past the cache so turning it off is immediate.
 */
export async function assertGithubSignInAvailable() {
  if (isGithubSsoConfigured() || isGithubAppSetByEnv()) return;
  const saved = await readSavedGithubApp();
  if (!saved || saved.signInEnabled) return;
  throw new APIError("FORBIDDEN", {
    code: "GITHUB_SIGN_IN_DISABLED",
    message: "GitHub sign-in is turned off on this instance.",
  });
}
