import { eq } from "drizzle-orm";
import { HTTPException } from "hono/http-exception";
import db from "../../database";
import { integrationTable, projectTable } from "../../database/schema";
import {
  listRepositoryIntegrations,
  type RepositoryProvider,
} from "./list-repository-integrations";

type IntegrationRow = typeof integrationTable.$inferSelect;

/**
 * Connects one more repository. The project lock makes concurrent requests for
 * the same repository see each other, so its webhooks never run twice.
 */
export function addRepositoryIntegration({
  projectId,
  provider,
  config,
  isActive = true,
  isSameRepository,
}: {
  projectId: string;
  provider: RepositoryProvider;
  config: Record<string, unknown>;
  isActive?: boolean;
  isSameRepository: (row: IntegrationRow) => boolean;
}) {
  return db.transaction(async (tx) => {
    const [project] = await tx
      .select({ id: projectTable.id })
      .from(projectTable)
      .where(eq(projectTable.id, projectId))
      .for("no key update");
    if (!project)
      throw new HTTPException(404, { message: "Project not found" });
    const connected = await listRepositoryIntegrations(projectId, provider, tx);
    if (connected.some(isSameRepository))
      throw new HTTPException(409, {
        message:
          "This repository is already connected to the project. Refresh and try again.",
      });
    const [created] = await tx
      .insert(integrationTable)
      .values({
        projectId,
        type: provider,
        config: JSON.stringify({
          ...config,
          // Only the first repository receives issues for new tasks by default.
          ...(connected.length > 0 && provider !== "tangled"
            ? { createIssues: false }
            : {}),
        }),
        isActive,
      })
      .returning();
    if (!created) throw new Error("Failed to connect the repository");
    return created;
  });
}
