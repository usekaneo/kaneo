import { and, eq } from "drizzle-orm";
import { HTTPException } from "hono/http-exception";
import { externalLinkTable } from "../../database/schema";
import type { IntegrationDatabase } from "../../plugins/github/services/integration-task-scope";
import type { SyncProvider } from "../../plugins/sync/rules";
import { getSyncIntegration } from "./get-integration";

/** Finds an issue link and the repository of this project it belongs to. */
export async function getSyncLinkIntegration(
  projectId: string,
  provider: SyncProvider,
  linkId: string,
  database: IntegrationDatabase,
) {
  const link = await database.query.externalLinkTable.findFirst({
    where: and(
      eq(externalLinkTable.id, linkId),
      eq(externalLinkTable.resourceType, "issue"),
    ),
  });
  if (!link?.integrationId)
    throw new HTTPException(404, { message: "Linked task not found" });
  const integration = await getSyncIntegration(
    projectId,
    provider,
    database,
    link.integrationId,
  );
  return { integration, link };
}
