import * as v from "valibot";
import { eq } from "drizzle-orm";
import { HTTPException } from "hono/http-exception";
import db from "../../database";
import { projectTable } from "../../database/schema";
import { addRepositoryIntegration } from "../../integrations/repositories/add-repository-integration";
import { listRepositoryIntegrations } from "../../integrations/repositories/list-repository-integrations";
import { savedRepositoryKey } from "../../integrations/repositories/repository-key";
import {
  type TangledConfig,
  tangledConfigSchema,
} from "../../plugins/tangled/config";
import type { TangledProjectConnectionBody } from "../schema";
import { getTangledIntegration } from "./project-connection";
import { verifyTangledRepository } from "./verify-tangled-repository";

type Body = TangledProjectConnectionBody;

export default async function createTangledIntegration({
  projectId,
  body,
}: {
  projectId: string;
  body: Body;
}) {
  const project = await db.query.projectTable.findFirst({
    where: eq(projectTable.id, projectId),
  });
  if (!project) throw new HTTPException(404, { message: "Project not found" });

  const isSameRepository = (row: { config: string }) =>
    savedRepositoryKey(
      row.config,
      (config: TangledConfig) => config.repositoryDid,
    ) === body.repositoryDid;
  const connected = await listRepositoryIntegrations(projectId, "tangled");
  if (connected.some(isSameRepository))
    throw new HTTPException(409, {
      message: "This Tangled repository is already connected",
    });

  const config = {
    origin: body.baseUrl,
    repositoryDid: body.repositoryDid,
    repositoryFullName: body.repositoryId,
    repositoryUrl: body.repositoryUrl,
    branchPattern: body.branchPattern,
    webhookSecret: body.webhookSecret,
    active: body.isActive,
  };
  const parsed = v.safeParse(tangledConfigSchema, config);
  if (!parsed.success) {
    throw new HTTPException(400, {
      message: "Invalid Tangled integration configuration",
    });
  }

  if (parsed.output.active) await verifyTangledRepository(parsed.output);

  const inserted = await addRepositoryIntegration({
    projectId,
    provider: "tangled",
    config: parsed.output,
    isActive: body.isActive,
    isSameRepository,
  }).catch((error) => {
    if (error instanceof HTTPException) throw error;
    // Drizzle query errors can contain the serialized webhook secret.
    throw new HTTPException(500, {
      message: "Failed to save Tangled integration",
    });
  });

  const result = await getTangledIntegration(projectId, inserted.id);
  if (!result)
    throw new HTTPException(500, {
      message: "Failed to load Tangled integration",
    });
  return result;
}
