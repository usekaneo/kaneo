import { and, eq } from "drizzle-orm";
import { HTTPException } from "hono/http-exception";
import db from "../../database";
import { integrationTable, projectTable } from "../../database/schema";
import { addRepositoryIntegration } from "../../integrations/repositories/add-repository-integration";
import { listRepositoryIntegrations } from "../../integrations/repositories/list-repository-integrations";
import { defaultGitHubConfig } from "../../plugins/github/config";
import { isSameGithubRepository, readGithubConfig } from "../same-repository";
import { verifyRepositoryOwner } from "./verify-repository-owner";

async function createGithubIntegration({
  userId,
  projectId,
  repositoryOwner,
  repositoryName,
}: {
  userId: string;
  projectId: string;
  repositoryOwner: string;
  repositoryName: string;
}) {
  const project = await db.query.projectTable.findFirst({
    where: eq(projectTable.id, projectId),
  });

  if (!project) {
    throw new HTTPException(404, { message: "Project not found" });
  }

  const binding = await verifyRepositoryOwner(
    userId,
    repositoryOwner,
    repositoryName,
  );
  const { installationId } = binding;

  const isSameRepository = (row: { config: string }) =>
    isSameGithubRepository(readGithubConfig(row.config), binding);
  const connected = await listRepositoryIntegrations(projectId, "github");
  const existingIntegration = connected.find(isSameRepository);

  // Unreadable settings may belong to this repository, so connecting it next
  // to them could handle its events twice.
  if (
    !existingIntegration &&
    connected.some((row) => !readGithubConfig(row.config))
  )
    throw new HTTPException(409, {
      message:
        "Disconnect the unreadable GitHub integration before connecting a repository",
    });
  const previousConfig = existingIntegration
    ? readGithubConfig(existingIntegration.config)
    : {};
  const config = { ...defaultGitHubConfig, ...previousConfig, ...binding };

  if (existingIntegration) {
    const [updatedIntegration] = await db
      .update(integrationTable)
      .set({
        config: JSON.stringify(config),
        isActive: true,
        updatedAt: new Date(),
      })
      .where(
        and(
          eq(integrationTable.id, existingIntegration.id),
          eq(integrationTable.config, existingIntegration.config),
        ),
      )
      .returning();

    if (!updatedIntegration)
      throw new HTTPException(409, {
        message: "GitHub integration changed; refresh before reconnecting",
      });

    return {
      id: updatedIntegration.id,
      projectId: updatedIntegration.projectId,
      repositoryOwner: binding.repositoryOwner,
      repositoryName: binding.repositoryName,
      installationId,
      requiresVerification: false,
      createIssues: config.createIssues !== false,
      isActive: updatedIntegration.isActive,
      createdAt: updatedIntegration.createdAt,
      updatedAt: updatedIntegration.updatedAt,
    };
  }

  const newIntegration = await addRepositoryIntegration({
    projectId,
    provider: "github",
    config,
    isSameRepository,
  });

  return {
    id: newIntegration.id,
    projectId: newIntegration.projectId,
    repositoryOwner: binding.repositoryOwner,
    repositoryName: binding.repositoryName,
    installationId,
    requiresVerification: false,
    createIssues:
      readGithubConfig(newIntegration.config)?.createIssues !== false,
    isActive: newIntegration.isActive,
    createdAt: newIntegration.createdAt,
    updatedAt: newIntegration.updatedAt,
  };
}

export default createGithubIntegration;
