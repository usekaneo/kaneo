import { getSavedGithubApp } from "./get-saved-github-app";
import { isGithubAppSetByEnv } from "./is-github-app-set-by-env";

/** The slug of the App whose credentials are in use. */
export async function getGithubAppSlug(): Promise<string | null> {
  if (!isGithubAppSetByEnv()) {
    const saved = await getSavedGithubApp();
    if (saved) return saved.slug;
  }
  return process.env.GITHUB_APP_NAME || null;
}
