import { normalizeGiteaBaseUrl } from "../../plugins/gitea/config";
import {
  normalizeGitlabBaseUrl,
  normalizeProjectPath,
} from "../../plugins/gitlab/config";

export function giteaRepositoryKey(config: {
  baseUrl?: string;
  repositoryOwner?: string;
  repositoryName?: string;
}) {
  return `${normalizeGiteaBaseUrl(config.baseUrl ?? "")} ${config.repositoryOwner}/${config.repositoryName}`.toLowerCase();
}

export function gitlabRepositoryKey(config: {
  baseUrl?: string;
  projectPath?: string;
}) {
  return `${normalizeGitlabBaseUrl(config.baseUrl ?? "")} ${normalizeProjectPath(config.projectPath ?? "")}`.toLowerCase();
}

/** The key of a saved connection, or undefined when its settings are unreadable. */
export function savedRepositoryKey<Config>(
  saved: string,
  keyOf: (config: Config) => string,
) {
  try {
    return keyOf(JSON.parse(saved) as Config);
  } catch {
    return undefined;
  }
}
