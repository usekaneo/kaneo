import * as v from "valibot";
import {
  type GitHubConfig,
  githubConfigSchema,
} from "../plugins/github/config";

type RepositoryIdentity = Pick<
  GitHubConfig,
  "repositoryId" | "repositoryOwner" | "repositoryName"
>;

export function readGithubConfig(saved: string) {
  let config: unknown;
  try {
    config = JSON.parse(saved);
  } catch {
    return undefined;
  }
  const parsed = v.safeParse(githubConfigSchema, config);
  return parsed.success ? parsed.output : undefined;
}

/** Names can be reused on GitHub, so they only identify legacy connections. */
export function isSameGithubRepository(
  saved: RepositoryIdentity | undefined,
  repository: RepositoryIdentity,
) {
  if (!saved) return false;
  if (saved.repositoryId !== undefined)
    return saved.repositoryId === repository.repositoryId;
  return (
    saved.repositoryOwner.toLowerCase() ===
      repository.repositoryOwner.toLowerCase() &&
    saved.repositoryName.toLowerCase() ===
      repository.repositoryName.toLowerCase()
  );
}
