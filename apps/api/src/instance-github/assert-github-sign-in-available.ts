import { APIError } from "better-auth/api";
import { isGithubSsoConfigured } from "../utils/github-sso-env";
import { isGithubAppSetByEnv } from "./is-github-app-set-by-env";
import { readSavedGithubApp } from "./read-saved-github-app";

/**
 * Refuse GitHub sign-in while the saved App is for repositories only. Hiding
 * the button is not enough: with open registration, anyone with a GitHub
 * account could join. Reads past the cache so turning it off is immediate.
 * `clientId` is the App a sign-in already used, which must still be current.
 */
export async function assertGithubSignInAvailable(clientId?: string) {
  if (isGithubSsoConfigured()) return;
  const saved = isGithubAppSetByEnv() ? null : await readSavedGithubApp();
  if (
    saved?.signInEnabled &&
    (clientId === undefined || clientId === saved.clientId)
  ) {
    return;
  }
  throw new APIError("FORBIDDEN", {
    code: "GITHUB_SIGN_IN_DISABLED",
    message: "GitHub sign-in is turned off on this instance.",
  });
}

/** Tokens from a replaced App must not overwrite ones from the current App. */
export async function assertGithubAppCurrent(clientId: string) {
  if (isGithubSsoConfigured()) return;
  const saved = isGithubAppSetByEnv() ? null : await readSavedGithubApp();
  if (saved?.clientId === clientId) return;
  throw new APIError("CONFLICT", {
    code: "GITHUB_APP_CHANGED",
    message: "The GitHub App changed. Link your account again.",
  });
}
