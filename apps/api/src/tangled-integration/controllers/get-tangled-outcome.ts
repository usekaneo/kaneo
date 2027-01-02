import { eq } from "drizzle-orm";
import { HTTPException } from "hono/http-exception";
import db from "../../database";
import { findRepositoryIntegration } from "../../integrations/repositories/find-repository-integration";
import { tangledIntegrationStateTable } from "../../database/schema";

export async function getTangledOutcome(
  projectId: string,
  integrationId?: string,
) {
  const integration = await findRepositoryIntegration(
    projectId,
    "tangled",
    integrationId,
  );
  if (!integration)
    throw new HTTPException(404, { message: "Tangled connection not found" });
  const state = await db.query.tangledIntegrationStateTable.findFirst({
    where: eq(tangledIntegrationStateTable.integrationId, integration.id),
  });
  if (!state?.checkedAt || !state.eventType || !state.outcome || !state.code)
    return null;
  return {
    eventType: state.eventType,
    outcome: state.outcome,
    code: state.code,
    ref: state.ref,
    checkedAt: state.checkedAt.toISOString(),
  };
}
