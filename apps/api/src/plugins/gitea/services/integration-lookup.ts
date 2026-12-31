import {
  baseUrlFromRepositoryHtmlUrl,
  type GiteaWebhookRepository,
} from "../utils/webhook-repo";
import { and, eq } from "drizzle-orm";
import db from "../../../database";
import { integrationTable } from "../../../database/schema";
import type { GiteaConfig } from "../config";
import { normalizeGiteaBaseUrl } from "../config";
import { activeIntegrationCondition } from "../../active-integration-condition";

export async function findAllIntegrationsByGiteaRepo(
  repository: GiteaWebhookRepository,
  integrationId?: string,
) {
  const normalized = baseUrlFromRepositoryHtmlUrl(repository.html_url);
  const owner = repository.owner?.login ?? repository.owner?.username;
  if (!normalized || !owner || !repository.name) return [];
  const conditions = [
    eq(integrationTable.type, "gitea"),
    activeIntegrationCondition(),
  ];
  if (integrationId) {
    conditions.push(eq(integrationTable.id, integrationId));
  }

  const integrations = await db.query.integrationTable.findMany({
    where: and(...conditions),
    with: {
      project: true,
    },
  });

  return integrations.filter((integration) => {
    try {
      const config = JSON.parse(integration.config) as GiteaConfig;
      const matches =
        normalizeGiteaBaseUrl(config.baseUrl) === normalized &&
        config.repositoryOwner === owner &&
        config.repositoryName === repository.name;
      if (integrationId && !matches) {
        console.warn("[Gitea Webhook] Signed integration repository mismatch", {
          integrationId,
        });
      }
      return matches;
    } catch {
      return false;
    }
  });
}
