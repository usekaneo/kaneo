import { and, asc, eq } from "drizzle-orm";
import db from "../../database";
import { integrationTable } from "../../database/schema";
import type { IntegrationDatabase } from "../../plugins/github/services/integration-task-scope";

export type RepositoryProvider = "github" | "gitea" | "gitlab" | "tangled";

/** A project's repositories for one provider, first connected first. */
export function listRepositoryIntegrations(
  projectId: string,
  provider: RepositoryProvider,
  database: IntegrationDatabase = db,
) {
  return database.query.integrationTable.findMany({
    where: and(
      eq(integrationTable.projectId, projectId),
      eq(integrationTable.type, provider),
    ),
    orderBy: [asc(integrationTable.createdAt), asc(integrationTable.id)],
  });
}
