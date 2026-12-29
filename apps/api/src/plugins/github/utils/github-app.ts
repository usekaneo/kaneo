import * as Sentry from "@sentry/node";
import { config } from "dotenv-mono";
import { App, Octokit } from "octokit";
import { getSavedGithubApp } from "../../../instance-github/get-saved-github-app";
import { isGithubAppSetByEnv } from "../../../instance-github/is-github-app-set-by-env";
import { decryptSecret } from "../../../notification-preferences/secrets";
import { boundedGithubFetch } from "../../../utils/bounded-github-fetch";
import { resolveFileSecret } from "../../../utils/file-secret";
import { type GitHubConfig, hasVerifiedGitHubBinding } from "../config";

config();

let githubAppInstance: App | null = null;
let githubImportAppInstance: App | null = null;

// Resolve the GitHub App private key from env in whichever form the host
// can carry. Orchestrators like Portainer's form-based stack editor strip
// real newlines from env values, so users end up with either an empty key
// or a single line containing literal "\n" sequences. Support three shapes:
//
//   1. GITHUB_PRIVATE_KEY = real multi-line PEM (the canonical form)
//   2. GITHUB_PRIVATE_KEY = single line with literal `\n` separators
//   3. GITHUB_PRIVATE_KEY_BASE64 = base64-encoded PEM (no newline issues)
//
// Returns "" when nothing is set; the caller's existence check handles that.
export function resolveGithubPrivateKey(): string {
  const base64 = resolveFileSecret("GITHUB_PRIVATE_KEY_BASE64");
  if (base64 && base64.trim() !== "") {
    return Buffer.from(base64.trim(), "base64").toString("utf8");
  }
  const raw = resolveFileSecret("GITHUB_PRIVATE_KEY") ?? "";
  if (raw.includes("\\n") && !raw.includes("\n")) {
    return raw.replace(/\\n/g, "\n");
  }
  return raw;
}

function createGithubApp(
  credentials: { appId: string; privateKey: string; webhookSecret: string },
  boundedImport: boolean,
): App {
  return new App({
    ...(boundedImport
      ? {
          Octokit: Octokit.defaults({
            throttle: { enabled: false },
            retry: { enabled: false },
            request: { fetch: boundedGithubFetch, timeout: 10_000 },
          }),
        }
      : {}),
    appId: credentials.appId,
    privateKey: credentials.privateKey,
    webhooks: { secret: credentials.webhookSecret },
  });
}

/** Throws when a configured secret file can't be read. */
export function getEnvironmentApp(boundedImport = false): App | null {
  if (!isGithubAppSetByEnv()) return null;
  const existing = boundedImport ? githubImportAppInstance : githubAppInstance;
  if (existing) return existing;

  const privateKey = resolveGithubPrivateKey();
  const webhookSecret = resolveFileSecret("GITHUB_WEBHOOK_SECRET");
  if (!webhookSecret || !privateKey) return null;

  const app = createGithubApp(
    { appId: process.env.GITHUB_APP_ID ?? "", privateKey, webhookSecret },
    boundedImport,
  );
  if (boundedImport) githubImportAppInstance = app;
  else githubAppInstance = app;
  return app;
}

type SavedInstances = { appId: string; app?: App; importApp?: App };
let savedInstances: SavedInstances | null = null;

async function getSavedApp(boundedImport: boolean): Promise<App | null> {
  const saved = await getSavedGithubApp();
  if (!saved) return null;
  // GitHub never reuses an App ID, so it identifies the credentials.
  if (savedInstances?.appId !== saved.appId) {
    savedInstances = { appId: saved.appId };
  }
  const key = boundedImport ? "importApp" : "app";
  const existing = savedInstances[key];
  if (existing) return existing;
  try {
    const app = createGithubApp(
      {
        appId: saved.appId,
        privateKey: decryptSecret(saved.privateKeyEncrypted) ?? "",
        webhookSecret: decryptSecret(saved.webhookSecretEncrypted) ?? "",
      },
      boundedImport,
    );
    savedInstances[key] = app;
    return app;
  } catch {
    console.error("The saved GitHub App credentials could not be read");
    return null;
  }
}

/** The environment's App wins over the one an administrator created. */
export async function getGithubApp(boundedImport = false): Promise<App | null> {
  return isGithubAppSetByEnv()
    ? getEnvironmentApp(boundedImport)
    : getSavedApp(boundedImport);
}

async function getInstallationOctokit(
  installationId: number,
  boundedImport = false,
) {
  const app = await getGithubApp(boundedImport);
  if (!app) {
    throw new Error("GitHub App not configured");
  }
  Sentry.addBreadcrumb({
    category: "integration",
    level: "info",
    data: { integration: "github", op: "installationOctokit" },
  });
  return app.getInstallationOctokit(installationId);
}

/** Prevent name reuse or transfer from redirecting writes to a different repository. */
export async function getVerifiedInstallationOctokit(
  config: GitHubConfig,
  boundedImport = false,
) {
  if (!hasVerifiedGitHubBinding(config) || !config.installationId) {
    throw new Error("GitHub integration requires verification");
  }
  const octokit = await getInstallationOctokit(
    config.installationId,
    boundedImport,
  );
  const { data: repository } = await octokit.rest.repos.get({
    owner: config.repositoryOwner,
    repo: config.repositoryName,
    request: { timeout: 10_000 },
  });
  if (repository.id !== config.repositoryId) {
    throw new Error(
      "GitHub repository identity changed; reconnect the integration",
    );
  }
  return octokit;
}
