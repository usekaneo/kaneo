import { randomUUID } from "node:crypto";
import { and, eq, sql } from "drizzle-orm";
import type db from "../../../database";
import {
  integrationTable,
  jobLeaseTable,
  projectTable,
} from "../../../database/schema";
import { activeIntegrationCondition } from "../../active-integration-condition";
import { hasVerifiedGitHubBinding } from "../config";

export const MOVE_PREFIX = "sync-move:";

// The normal task.moved delivery runs immediately. If the process exits
// after commit, a later sweep can still start that exact export or restore.
export async function queueGithubMove(
  tx: Parameters<Parameters<typeof db.transaction>[0]>[0],
  taskId: string,
  projectId: string,
  integrationId?: string,
) {
  const name = MOVE_PREFIX + taskId;
  await tx.delete(jobLeaseTable).where(eq(jobLeaseTable.name, name));
  if (!integrationId) return;
  const [binding] = await tx
    .select({
      workspaceId: projectTable.workspaceId,
      config: integrationTable.config,
    })
    .from(integrationTable)
    .innerJoin(projectTable, eq(projectTable.id, integrationTable.projectId))
    .where(
      and(
        eq(projectTable.id, projectId),
        eq(integrationTable.id, integrationId),
        activeIntegrationCondition(),
      ),
    );
  if (!binding) return;
  let repositoryId: number;
  try {
    const config = JSON.parse(binding.config);
    if (!hasVerifiedGitHubBinding(config)) return;
    repositoryId = config.repositoryId;
  } catch {
    return;
  }
  await tx.insert(jobLeaseTable).values({
    name,
    owner: JSON.stringify({
      id: randomUUID(),
      attempt: 0,
      projectId,
      integrationId,
      repositoryId,
      workspaceId: binding.workspaceId,
    }),
    expiresAt: sql`timezone('UTC', clock_timestamp()) + interval '1 minute'`,
  });
}
