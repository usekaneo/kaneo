import { and, asc, eq, inArray } from "drizzle-orm";
import db from "../../database";
import { integrationTable } from "../../database/schema";
import { readSyncRules, syncProviders } from "./rules";
import { activeIntegrationCondition } from "../active-integration-condition";

export async function getSyncIntegrations(
  projectId: string,
  integrationId?: string,
  { includeLegacyGithub = false }: { includeLegacyGithub?: boolean } = {},
) {
  const rows = await db.query.integrationTable.findMany({
    where: and(
      eq(integrationTable.projectId, projectId),
      activeIntegrationCondition(),
      inArray(integrationTable.type, [...syncProviders]),
      integrationId ? eq(integrationTable.id, integrationId) : undefined,
    ),
    // The repository connected first gets the task's issue.
    orderBy: [asc(integrationTable.createdAt), asc(integrationTable.id)],
  });
  return rows.flatMap((integration) => {
    try {
      const config = JSON.parse(integration.config) as Record<string, unknown>;
      if (!config || typeof config !== "object" || Array.isArray(config))
        return [];
      return ((includeLegacyGithub && integration.type === "github") ||
        config.syncRules !== undefined) &&
        readSyncRules(config)
        ? [{ ...integration, parsedConfig: config }]
        : [];
    } catch {
      return [];
    }
  });
}
