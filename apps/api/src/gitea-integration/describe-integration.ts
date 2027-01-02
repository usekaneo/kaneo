import type { integrationTable } from "../database/schema";
import { maskAccessToken } from "../integrations/mask-access-token";
import { defaultGiteaConfig, type GiteaConfig } from "../plugins/gitea/config";
import { normalizeApiServerUrl } from "../utils/openapi-spec";

export function describeGiteaIntegration(
  integration: typeof integrationTable.$inferSelect,
  includeWebhookSecret: boolean,
) {
  const config = JSON.parse(integration.config) as GiteaConfig;

  const apiBase = normalizeApiServerUrl(
    process.env.KANEO_API_URL || "http://localhost:1337",
  );

  return {
    id: integration.id,
    projectId: integration.projectId,
    baseUrl: config.baseUrl,
    repositoryOwner: config.repositoryOwner,
    repositoryName: config.repositoryName,
    maskedAccessToken: maskAccessToken(config.accessToken),
    webhookUrl: `${apiBase.replace(/\/$/, "")}/gitea-integration/webhook/${integration.id}`,
    webhookSecret: includeWebhookSecret ? (config.webhookSecret ?? "") : "",
    branchPattern: config.branchPattern || defaultGiteaConfig.branchPattern,
    commentTaskLinkOnGiteaIssue: config.commentTaskLinkOnGiteaIssue !== false,
    createIssues: config.createIssues !== false,
    isActive: integration.isActive,
    createdAt: integration.createdAt,
    updatedAt: integration.updatedAt,
  };
}
