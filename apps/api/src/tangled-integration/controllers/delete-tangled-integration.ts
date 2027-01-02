import { eq } from "drizzle-orm";
import { HTTPException } from "hono/http-exception";
import db from "../../database";
import { integrationTable } from "../../database/schema";
import { publishEvent } from "../../events";
import { findRepositoryIntegration } from "../../integrations/repositories/find-repository-integration";

export default async function deleteTangledIntegration(
  projectId: string,
  integrationId?: string,
) {
  const integration = await findRepositoryIntegration(
    projectId,
    "tangled",
    integrationId,
  );
  const [deleted] = integration
    ? await db
        .delete(integrationTable)
        .where(eq(integrationTable.id, integration.id))
        .returning({ id: integrationTable.id })
    : [];
  if (!deleted)
    throw new HTTPException(404, { message: "Tangled integration not found" });
  await publishEvent("project.updated", { projectId, linksChanged: true });
  return { success: true as const };
}
