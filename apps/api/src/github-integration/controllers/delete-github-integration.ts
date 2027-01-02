import { eq } from "drizzle-orm";
import { HTTPException } from "hono/http-exception";
import db from "../../database";
import { integrationTable } from "../../database/schema";
import { findRepositoryIntegration } from "../../integrations/repositories/find-repository-integration";

async function deleteGithubIntegration(
  projectId: string,
  integrationId?: string,
) {
  const integration = await findRepositoryIntegration(
    projectId,
    "github",
    integrationId,
  );

  if (!integration) {
    throw new HTTPException(404, { message: "GitHub integration not found" });
  }

  await db
    .delete(integrationTable)
    .where(eq(integrationTable.id, integration.id));

  return { success: true, message: "GitHub integration deleted" };
}

export default deleteGithubIntegration;
