import { and, eq, like, lte, sql } from "drizzle-orm";
import { z } from "zod";
import db from "../../../database";
import {
  externalLinkTable,
  jobLeaseTable,
  projectTable,
  taskTable,
} from "../../../database/schema";
import { canSyncTask } from "../../sync/eligibility";
import { getSyncIntegrations } from "../../sync/integrations";
import { canCreateIssue } from "../../sync/issue-repository";
import { issueSyncFailure } from "../../sync/issue-sync-failure";
import { reconcileTaskSync } from "../../sync/reconcile";
import { MOVE_PREFIX } from "./queue-github-move";
import { parseLinkMetadata } from "../utils/parse-link-metadata";

const moveSchema = z.object({
  id: z.string(),
  projectId: z.string(),
  workspaceId: z.string(),
  integrationId: z.string(),
  repositoryId: z.number().int().positive(),
  attempt: z.number().int().nonnegative(),
});
const due = lte(
  jobLeaseTable.expiresAt,
  sql`timezone('UTC', clock_timestamp())`,
);

async function needsLink(taskId: string, integrationId: string) {
  const link = await db.query.externalLinkTable.findFirst({
    where: and(
      eq(externalLinkTable.taskId, taskId),
      eq(externalLinkTable.integrationId, integrationId),
      eq(externalLinkTable.resourceType, "issue"),
    ),
    columns: { id: true, metadata: true },
  });
  if (!link) return true;
  const metadata = parseLinkMetadata(link.metadata, {
    externalLinkId: link.id,
    source: "move_recovery",
  });
  // Restored links commit their own deferred repair and cooldown with the link.
  return (
    metadata.syncInitializationPending === true &&
    metadata.syncRestored !== true
  );
}

async function recover(taskId: string, job: z.infer<typeof moveSchema>) {
  const { projectId, integrationId, workspaceId, repositoryId } = job;
  if (!(await needsLink(taskId, integrationId))) return true;
  const [task] = await db
    .select({ id: taskTable.id })
    .from(taskTable)
    .innerJoin(projectTable, eq(projectTable.id, taskTable.projectId))
    .where(
      and(
        eq(taskTable.id, taskId),
        eq(taskTable.projectId, projectId),
        eq(projectTable.workspaceId, workspaceId),
      ),
    );
  if (!task) return true;
  const [binding] = await getSyncIntegrations(projectId, integrationId, {
    includeLegacyGithub: true,
  });
  if (
    binding?.type !== "github" ||
    binding.parsedConfig.repositoryId !== repositoryId ||
    !(await canSyncTask(taskId, integrationId, undefined, binding.config)) ||
    !(await canCreateIssue(taskId, integrationId))
  )
    return true;
  await reconcileTaskSync(projectId, taskId, integrationId, {
    includeLegacyGithub: true,
    expectedGithubRepositoryId: repositoryId,
  });
  return !(await needsLink(taskId, integrationId));
}

export async function replayGithubMoves() {
  let degraded = false;
  const pending = await db
    .select({ name: jobLeaseTable.name, owner: jobLeaseTable.owner })
    .from(jobLeaseTable)
    .where(and(like(jobLeaseTable.name, MOVE_PREFIX + "%"), due))
    .orderBy(jobLeaseTable.expiresAt, jobLeaseTable.name)
    .limit(25);
  for (const { name, owner } of pending) {
    try {
      const job = moveSchema.parse(JSON.parse(owner));
      // Claim and schedule the next attempt in one short statement. A new
      // move always has a different owner, even on a round trip to this repo.
      const next = JSON.stringify({ ...job, attempt: job.attempt + 1 });
      const minutes = 2 ** Math.min(job.attempt, 6);
      const [claimed] = await db
        .update(jobLeaseTable)
        .set({
          owner: next,
          expiresAt: sql`timezone('UTC', clock_timestamp()) + ${minutes} * interval '1 minute'`,
        })
        .where(
          and(
            eq(jobLeaseTable.name, name),
            eq(jobLeaseTable.owner, owner),
            due,
          ),
        )
        .returning({ name: jobLeaseTable.name });
      if (!claimed) continue;
      if (await recover(name.slice(MOVE_PREFIX.length), job)) {
        await db
          .delete(jobLeaseTable)
          .where(
            and(eq(jobLeaseTable.name, name), eq(jobLeaseTable.owner, next)),
          );
      } else {
        degraded = true;
      }
    } catch (error) {
      degraded = true;
      console.error(
        "Could not resume a moved GitHub issue",
        issueSyncFailure(error, "move_recovery"),
      );
    }
  }
  return { degraded };
}
