import type { GitlabWebhookProject } from "../utils/payload";
import { baseUrlFromProjectWebUrl } from "../utils/webhook-project";
import { and, eq } from "drizzle-orm";
import db from "../../../database";
import { integrationTable } from "../../../database/schema";
import type { GitlabConfig } from "../config";
import { normalizeGitlabBaseUrl, normalizeProjectPath } from "../config";
import { activeIntegrationCondition } from "../../active-integration-condition";

export async function findAllIntegrationsByGitlabProject(
  project: GitlabWebhookProject,
  integrationId?: string,
) {
  const normalizedBase = baseUrlFromProjectWebUrl(
    project.web_url,
    project.path_with_namespace,
  );
  if (!normalizedBase) return [];
  const normalizedPath = normalizeProjectPath(project.path_with_namespace);
  const conditions = [
    eq(integrationTable.type, "gitlab"),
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
      const config = JSON.parse(integration.config) as GitlabConfig;
      const matches =
        normalizeGitlabBaseUrl(config.baseUrl) === normalizedBase &&
        normalizeProjectPath(config.projectPath) === normalizedPath;
      if (integrationId && !matches) {
        console.warn("[GitLab Webhook] Signed integration project mismatch", {
          integrationId,
        });
      }
      return matches;
    } catch {
      return false;
    }
  });
}
