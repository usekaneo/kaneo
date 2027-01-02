import { eq } from "drizzle-orm";
import { HTTPException } from "hono/http-exception";
import db from "../../database";
import { projectTable } from "../../database/schema";
import { findRepositoryIntegration } from "../../integrations/repositories/find-repository-integration";
import type { IntegrationDatabase } from "../../plugins/github/services/integration-task-scope";
import { readSyncRules, type SyncProvider } from "../../plugins/sync/rules";

export async function getSyncIntegration(
  projectId: string,
  provider: SyncProvider,
  database: IntegrationDatabase = db,
  integrationId?: string,
) {
  const integration = await findRepositoryIntegration(
    projectId,
    provider,
    integrationId,
    database,
  );
  const project =
    integration &&
    (await database.query.projectTable.findFirst({
      where: eq(projectTable.id, projectId),
    }));
  if (!integration || !project)
    throw new HTTPException(404, { message: "Integration not found" });
  if (!readSyncRules(integration.config))
    throw new HTTPException(409, {
      message: "Invalid sync rules; repair the integration configuration",
    });
  return { ...integration, project };
}
