import { getSavedGithubApp } from "./get-saved-github-app";

export async function getGithubAppSlug(): Promise<string | null> {
  return (
    process.env.GITHUB_APP_NAME || (await getSavedGithubApp())?.slug || null
  );
}
