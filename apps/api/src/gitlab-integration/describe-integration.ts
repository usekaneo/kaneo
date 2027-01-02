import type { integrationTable } from "../database/schema";
import { maskAccessToken } from "../integrations/mask-access-token";
import {
  defaultGitlabConfig,
  type GitlabConfig,
} from "../plugins/gitlab/config";
import { tokenTypeOf } from "../plugins/gitlab/utils/gitlab-api";
import { normalizeApiServerUrl } from "../utils/openapi-spec";

export function describeGitlabIntegration(
  integration: typeof integrationTable.$inferSelect,
  includeSecrets: boolean,
) {
  const config = JSON.parse(integration.config) as GitlabConfig;

  const apiBase = normalizeApiServerUrl(
    process.env.KANEO_API_URL || "http://localhost:1337",
  );

  return {
    id: integration.id,
    projectId: integration.projectId,
    baseUrl: config.baseUrl,
    projectPath: config.projectPath,
    tokenType: tokenTypeOf(config),
    maskedAccessToken: includeSecrets
      ? maskAccessToken(config.accessToken)
      : "",
    webhookUrl: `${apiBase.replace(/\/$/, "")}/gitlab-integration/webhook/${integration.id}`,
    webhookSecret: includeSecrets ? (config.webhookSecret ?? "") : "",
    branchPattern: config.branchPattern || defaultGitlabConfig.branchPattern,
    commentTaskLinkOnGitlabIssue: config.commentTaskLinkOnGitlabIssue !== false,
    createIssues: config.createIssues !== false,
    isActive: integration.isActive,
    createdAt: integration.createdAt,
    updatedAt: integration.updatedAt,
  };
}
