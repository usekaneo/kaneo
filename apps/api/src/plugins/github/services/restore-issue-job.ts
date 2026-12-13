import { randomUUID } from "node:crypto";
import { and, eq, sql } from "drizzle-orm";
import db from "../../../database";
import {
  externalLinkTable,
  integrationTable,
  taskTable,
} from "../../../database/schema";
import { activeIntegrationCondition } from "../../active-integration-condition";
import { readSyncRules } from "../../sync/rules";
import { sameConfig } from "../../sync/same-config";
import { hasVerifiedGitHubBinding } from "../config";
import {
  issueEditScope,
  parseDeferredIssueEdit,
} from "../utils/deferred-issue-edit";
import { parseLinkMetadata } from "../utils/parse-link-metadata";
import { isRestoreRetry } from "../utils/restore-retry";
import { linkedTaskScope } from "./integration-task-scope";
import { updateExternalLink } from "./link-manager";
import { withIntegrationLink } from "./with-integration-link";

type Link = { id: string; taskId: string; externalId: string };
type Binding = { id: string; projectId: string; config: string; type: string };
export type RestoreAttempt = {
  link: Link;
  binding: Binding;
  jobId: string;
  repositoryId: number;
};

const stopped = (reason: string) => ({
  // Keep the issue number reserved. Losing this link could cause the next
  // reconciliation to create a duplicate in place of an unavailable issue.
  syncFilterPaused: true,
  syncInitializationPending: false,
  syncRestoreAfter: null,
  syncRestoreFailure: reason,
});

export async function prepareIssueRestore(
  link: Link,
  binding: Binding,
): Promise<RestoreAttempt | undefined> {
  return db.transaction(async (tx) => {
    const [current] = await tx
      .select({
        config: integrationTable.config,
        enabled: sql<boolean>`${activeIntegrationCondition()}`,
      })
      .from(integrationTable)
      .where(
        and(
          eq(integrationTable.id, binding.id),
          eq(integrationTable.projectId, binding.projectId),
          eq(integrationTable.type, "github"),
        ),
      )
      .for("share");
    if (
      !current ||
      (current.config !== binding.config &&
        !sameConfig(current.config, binding.config))
    )
      return;
    // Keep the task-before-link lock order used by withIntegrationLink.
    const [task] = await tx
      .select({ id: taskTable.id })
      .from(taskTable)
      .where(linkedTaskScope(link.taskId, binding.projectId))
      .for("share");
    if (!task) return;
    const [locked] = await tx
      .select({ metadata: externalLinkTable.metadata })
      .from(externalLinkTable)
      .where(
        and(
          eq(externalLinkTable.id, link.id),
          eq(externalLinkTable.taskId, link.taskId),
          eq(externalLinkTable.integrationId, binding.id),
          eq(externalLinkTable.resourceType, "issue"),
          eq(externalLinkTable.externalId, link.externalId),
        ),
      )
      .for("update");
    if (!locked) return;
    const metadata = parseLinkMetadata(locked.metadata, {
      externalLinkId: link.id,
      source: "issue_restoration",
    });
    if (
      metadata.syncRestored !== true ||
      metadata.syncInitializationPending !== true
    )
      return;
    let job = parseDeferredIssueEdit(metadata.deferredIssueEdit);
    if (job && !isRestoreRetry(job)) return;
    const config = readSyncRules(current.config) && JSON.parse(current.config);
    if (
      !current.enabled ||
      metadata.syncFilterPaused === true ||
      !config ||
      !hasVerifiedGitHubBinding(config)
    ) {
      // Re-enabling a connection runs project reconciliation, which can
      // recreate the repair from its pinned repository and issue number.
      if (job)
        await updateExternalLink(link.id, { completeDeferredEdit: job.id }, tx);
      return;
    }

    const repositoryId = String(config.repositoryId);
    const scope = issueEditScope(binding);
    // Older pending links can prove their identity only via an unchanged scope.
    if (
      metadata.syncRestoreRepositoryId !== repositoryId &&
      !(metadata.syncRestoreRepositoryId === undefined && job?.scope === scope)
    ) {
      await updateExternalLink(
        link.id,
        {
          metadata: stopped("repository_changed"),
          completeDeferredEdit: job?.id,
        },
        tx,
      );
      return;
    }
    if (
      job?.scope !== scope ||
      metadata.syncRestoreRepositoryId !== repositoryId
    ) {
      job = {
        fields: [],
        repairFields: ["state"],
        ...job,
        id: randomUUID(),
        scope,
      };
      await tx
        .update(externalLinkTable)
        .set({
          metadata: JSON.stringify({
            ...metadata,
            syncRestoreRepositoryId: repositoryId,
            deferredIssueEdit: job,
          }),
        })
        .where(eq(externalLinkTable.id, link.id));
    }
    if (
      typeof metadata.syncRestoreAfter === "number" &&
      metadata.syncRestoreAfter > Date.now()
    )
      return;
    return {
      link,
      binding: { ...binding, config: current.config },
      jobId: job.id,
      repositoryId: Number(repositoryId),
    };
  });
}

export async function updateIssueRestore(
  { link, binding, jobId, repositoryId }: RestoreAttempt,
  result: "verified" | "finished" | { unavailable: boolean; retryAt?: number },
) {
  return withIntegrationLink(
    link,
    binding,
    async (tx, _afterCommit, locked) => {
      if (
        locked.externalId !== link.externalId ||
        locked.resourceType !== "issue"
      )
        return;
      const metadata = parseLinkMetadata(locked.metadata, {
        externalLinkId: link.id,
        source: "issue_restoration",
      });
      const job = parseDeferredIssueEdit(metadata.deferredIssueEdit);
      const scope = issueEditScope(binding);
      if (
        !job ||
        !isRestoreRetry(job) ||
        job.scope !== scope ||
        metadata.syncRestored !== true ||
        metadata.syncRestoreRepositoryId !== String(repositoryId) ||
        metadata.syncInitializationPending !== true
      )
        return;
      // A failed state PATCH may have requeued this repair under a new ID.
      // Count that failure without letting an old success clear newer work.
      if (typeof result === "string" && job.id !== jobId) return;
      if (result === "verified")
        return updateExternalLink(
          link.id,
          { metadata: { syncRestoreVerifiedScope: scope } },
          tx,
        );
      if (result === "finished") {
        if (metadata.syncRestoreVerifiedScope !== scope) return;
        await updateExternalLink(
          link.id,
          {
            metadata: {
              syncInitializationPending: false,
              syncRestoreVerifiedScope: null,
              syncRestoreAfter: null,
              syncRestoreAttempts: 0,
            },
            completeRestoredState: jobId,
          },
          tx,
        );
        return;
      }
      const previous = metadata.syncRestoreAttempts;
      const attempts =
        typeof previous === "number" &&
        Number.isSafeInteger(previous) &&
        previous > 0
          ? previous + 1
          : 1;
      const terminal = result.unavailable || attempts >= 6;
      const delay = Math.min(60_000 * 2 ** (attempts - 1), 15 * 60_000);
      await updateExternalLink(
        link.id,
        {
          metadata: {
            syncRestoreAttempts: attempts,
            syncRestoreVerifiedScope: null,
            ...(terminal
              ? stopped(result.unavailable ? "unavailable" : "attempt_limit")
              : {
                  syncRestoreAfter: Math.max(
                    Date.now() + delay,
                    result.retryAt ?? 0,
                  ),
                }),
          },
          ...(terminal ? { completeDeferredEdit: job.id } : {}),
        },
        tx,
      );
    },
    binding,
    "restore-reservation",
  );
}
