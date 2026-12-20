import { and, eq, sql } from "drizzle-orm";
import db from "../../database";
import {
  externalLinkTable,
  integrationTable,
  jobLeaseTable,
} from "../../database/schema";
import { activeIntegrationCondition } from "../active-integration-condition";
import { replayIssueCreationReceipts } from "./replay-issue-creation-receipts";
import { fetchDeferredIssueOpen } from "./fetch-deferred-issue-open";
import {
  type DeferredOpen,
  issueCreationPending,
  matchesDeferredOpen,
} from "./wait-for-issue-creation";

async function replay(name: string, owner: string) {
  const job = JSON.parse(owner) as DeferredOpen;
  if (
    !Number.isSafeInteger(job.number) ||
    job.number <= 0 ||
    name !== `sync-open:${job.integrationId}:${job.number}`
  )
    throw new Error("Invalid deferred issue identity");
  const integration = await db.query.integrationTable.findFirst({
    where: eq(integrationTable.id, job.integrationId),
    with: { project: true },
  });
  // Removed or repointed bindings must never receive work from a former target.
  if (!integration || !matchesDeferredOpen(integration, job)) return true;
  const eligible = await db.query.integrationTable.findFirst({
    columns: { id: true },
    where: and(
      eq(integrationTable.id, job.integrationId),
      eq(integrationTable.config, integration.config),
      activeIntegrationCondition(),
    ),
  });
  if (!eligible) return false;
  const linked = await db.query.externalLinkTable.findFirst({
    columns: { id: true },
    where: and(
      eq(externalLinkTable.integrationId, job.integrationId),
      eq(externalLinkTable.resourceType, "issue"),
      eq(externalLinkTable.externalId, String(job.number)),
    ),
  });
  if (linked) return true;
  if (
    await issueCreationPending(
      db,
      job.integrationId,
      job.taskId,
      job.scope,
      job.number,
    )
  )
    return false;
  await fetchDeferredIssueOpen(integration, job);
  return true;
}

// Claim a bounded batch atomically. No transaction spans a provider request.
// A new delivery replaces the owner, so an older replay cannot clear its work.
export async function replayDeferredIssueOpens() {
  const jobs = await db.execute<{ name: string; owner: string }>(sql`
    with due as (
      select name from job_lease
      where name like 'sync-open:%' and expires_at <= timezone('UTC', clock_timestamp())
      order by expires_at, name limit 10 for update skip locked
    )
    update job_lease j
    set expires_at = timezone('UTC', clock_timestamp()) + interval '5 minutes'
    from due where j.name = due.name returning j.name, j.owner
  `);
  let degraded = await replayIssueCreationReceipts();
  for (const { name, owner } of jobs.rows) {
    try {
      if (await replay(name, owner)) {
        await db
          .delete(jobLeaseTable)
          .where(
            and(eq(jobLeaseTable.name, name), eq(jobLeaseTable.owner, owner)),
          );
      }
    } catch {
      // Provider exceptions may contain credentials and private issue data.
      degraded = true;
    }
  }
  return { degraded };
}
