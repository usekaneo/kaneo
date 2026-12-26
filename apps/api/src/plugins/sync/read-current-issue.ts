import type { GiteaConfig } from "../gitea/config";
import { createGiteaClient } from "../gitea/utils/gitea-api";
import type { GitHubConfig } from "../github/config";
import { getVerifiedInstallationOctokit } from "../github/utils/github-app";

export async function readCurrentIssue(
  provider: "github" | "gitea",
  rawConfig: string,
  number: number,
) {
  if (provider === "gitea") {
    const config = JSON.parse(rawConfig) as GiteaConfig;
    return createGiteaClient(config).getIssue(
      config.repositoryOwner,
      config.repositoryName,
      number,
    );
  }
  const config = JSON.parse(rawConfig) as GitHubConfig;
  const octokit = await getVerifiedInstallationOctokit(config);
  const { data } = await octokit.rest.issues.get({
    owner: config.repositoryOwner,
    repo: config.repositoryName,
    issue_number: number,
  });
  return data;
}
