import { eq } from "drizzle-orm";
import { HTTPException } from "hono/http-exception";
import db from "../../database";
import { integrationTable } from "../../database/schema";
import { findRepositoryIntegration } from "../../integrations/repositories/find-repository-integration";

async function deleteGitlabIntegration(
  projectId: string,
  integrationId?: string,
) {
  const integration = await findRepositoryIntegration(
    projectId,
    "gitlab",
    integrationId,
  );

  if (!integration) {
    throw new HTTPException(404, { message: "GitLab integration not found" });
  }

  await db
    .delete(integrationTable)
    .where(eq(integrationTable.id, integration.id));

  return { success: true, message: "GitLab integration deleted" };
}

export default deleteGitlabIntegration;
