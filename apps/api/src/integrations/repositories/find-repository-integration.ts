import { HTTPException } from "hono/http-exception";
import db from "../../database";
import type { IntegrationDatabase } from "../../plugins/github/services/integration-task-scope";
import {
  listRepositoryIntegrations,
  type RepositoryProvider,
} from "./list-repository-integrations";

/**
 * Finds the repository a request is about. Clients written for a single
 * repository omit the ID, which stays valid until it becomes ambiguous.
 */
export async function findRepositoryIntegration(
  projectId: string,
  provider: RepositoryProvider,
  integrationId?: string,
  database: IntegrationDatabase = db,
) {
  const connected = await listRepositoryIntegrations(
    projectId,
    provider,
    database,
  );
  if (integrationId) return connected.find((row) => row.id === integrationId);
  if (connected.length > 1)
    throw new HTTPException(409, {
      message:
        "This project has several connected repositories. Set integrationId to choose one.",
    });
  return connected[0];
}
