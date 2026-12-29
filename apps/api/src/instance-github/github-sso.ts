import { AsyncLocalStorage } from "node:async_hooks";
import { decryptSecret } from "../notification-preferences/secrets";
import {
  getGithubSsoOAuthCredentials,
  isGithubSsoConfigured,
} from "../utils/github-sso-env";
import { getSavedGithubApp } from "./get-saved-github-app";

type Credentials = { clientId: string; clientSecret: string };

const NOT_CONFIGURED: Credentials = { clientId: "", clientSecret: "" };

// One request must use one App from start to finish, even if an administrator
// replaces it meanwhile.
const request = new AsyncLocalStorage<{ credentials?: Credentials }>();

export function runWithGithubSso<T>(callback: () => T): T {
  return request.run({}, callback);
}

export function getGithubSso(): Credentials {
  return request.getStore()?.credentials ?? getGithubSsoOAuthCredentials();
}

/**
 * better-auth reads provider options when it handles a request, so getters let
 * it use a GitHub App created after startup. Call `loadGithubSso` first.
 */
export const githubSsoOptions: Credentials = {
  get clientId() {
    return getGithubSso().clientId;
  },
  get clientSecret() {
    return getGithubSso().clientSecret;
  },
};

async function readCredentials(): Promise<Credentials> {
  const saved = isGithubSsoConfigured() ? null : await getSavedGithubApp();
  if (!saved) return getGithubSsoOAuthCredentials();
  return {
    clientId: saved.clientId,
    clientSecret: decryptSecret(saved.clientSecretEncrypted) ?? "",
  };
}

/** Unreadable GitHub credentials must not stop other providers. */
export async function loadGithubSso() {
  const store = request.getStore();
  if (!store) return;
  try {
    store.credentials = await readCredentials();
  } catch {
    console.error("The GitHub sign-in credentials could not be read");
    store.credentials = NOT_CONFIGURED;
  }
}
