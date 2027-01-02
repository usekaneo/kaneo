import type { integrationTable } from "../../database/schema";
import { listRepositoryIntegrations } from "../../integrations/repositories/list-repository-integrations";
import { selectRepositoryIntegration } from "../../integrations/repositories/select-repository-integration";
import type { TangledConfig } from "../../plugins/tangled/config";
import { normalizeApiServerUrl } from "../../utils/openapi-spec";

function describeTangledIntegration(
  integration: typeof integrationTable.$inferSelect,
) {
  const config = JSON.parse(integration.config) as TangledConfig;
  return {
    integrationId: integration.id,
    webhookUrl: `${normalizeApiServerUrl(process.env.KANEO_API_URL || "http://localhost:1337").replace(/\/$/, "")}/tangled-integration/webhook/${encodeURIComponent(integration.id)}`,
    baseUrl: config.origin,
    repositoryId: config.repositoryFullName,
    repositoryDid: config.repositoryDid,
    repositoryUrl: config.repositoryUrl,
    branchPattern: config.branchPattern,
    isActive: integration.isActive ?? config.active,
    hasSecret: Boolean(config.webhookSecret),
  };
}

export async function getTangledIntegration(
  projectId: string,
  integrationId?: string,
) {
  const integration = await selectRepositoryIntegration(
    projectId,
    "tangled",
    integrationId,
  );
  return integration ? describeTangledIntegration(integration) : null;
}

export async function listTangledIntegrations(projectId: string) {
  const integrations = await listRepositoryIntegrations(projectId, "tangled");
  return integrations.map(describeTangledIntegration);
}
