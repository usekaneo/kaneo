import { createHash } from "node:crypto";
import { normalizeGiteaBaseUrl } from "../gitea/config";
import { normalizeGitlabBaseUrl, normalizeProjectPath } from "../gitlab/config";

// Scope work to the repository and project, independently of credential
// rotation. Never put tokens, issue text or user identities in job_lease.
export function issueCreationScope(
  projectId: string,
  config: Record<string, unknown>,
  provider: string,
) {
  const repository =
    provider === "github"
      ? [config.repositoryId]
      : provider === "gitlab"
        ? [
            normalizeGitlabBaseUrl(String(config.baseUrl)),
            normalizeProjectPath(String(config.projectPath)),
          ]
        : [
            normalizeGiteaBaseUrl(String(config.baseUrl)),
            config.repositoryOwner,
            config.repositoryName,
          ];
  return createHash("sha256")
    .update(JSON.stringify([projectId, provider, ...repository]))
    .digest("hex");
}

export function exportIntentKey(
  integrationId: string,
  taskId: string,
  scope: string,
) {
  return `sync-export:${integrationId}:${taskId}:${scope}`;
}

// Keep the receipt name and numeric owner compatible with import and replay.
export function exportTextKey(receiptName: string) {
  return `sync-export-text:${receiptName.slice("sync-export:".length)}`;
}
