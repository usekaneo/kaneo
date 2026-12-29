import { decryptSecret } from "../notification-preferences/secrets";
import {
  getGithubSsoOAuthCredentials,
  isGithubSsoConfigured,
} from "../utils/github-sso-env";
import { getSavedGithubApp } from "./get-saved-github-app";

type Credentials = { clientId: string; clientSecret: string };

let current: Credentials = getGithubSsoOAuthCredentials();

/**
 * better-auth reads provider options when it handles a request, so getters let
 * it use a GitHub App created after startup. Call `refreshGithubSso` first.
 */
export const githubSsoOptions: Credentials = {
  get clientId() {
    return current.clientId;
  },
  get clientSecret() {
    return current.clientSecret;
  },
};

export async function refreshGithubSso() {
  const saved = isGithubSsoConfigured() ? null : await getSavedGithubApp();
  current = saved
    ? {
        clientId: saved.clientId,
        clientSecret: decryptSecret(saved.clientSecretEncrypted) ?? "",
      }
    : getGithubSsoOAuthCredentials();
}
