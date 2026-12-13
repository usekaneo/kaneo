import { outgoingPredicate } from "./task-predicate";
import { sameConfig } from "./same-config";
import { and, eq } from "drizzle-orm";
import db from "../../database";
import {
  externalLinkTable,
  integrationTable,
  projectTable,
  taskTable,
} from "../../database/schema";
import type { RestoreAttempt } from "../github/services/restore-issue-job";
import {
  issueEditScope,
  parseDeferredIssueEdit,
} from "../github/utils/deferred-issue-edit";
import { isRestoreRetry } from "../github/utils/restore-retry";
import { parseLinkMetadata } from "../github/utils/parse-link-metadata";
import { updateExternalLink } from "../github/services/link-manager";
import { activeIntegrationCondition } from "../active-integration-condition";
import type { IntegrationDatabase } from "../github/services/integration-task-scope";
import { isSyncPaused, readSyncRules, type LabelRule } from "./rules";

export async function taskMatchesRule(
  taskId: string,
  projectId: string,
  rule: LabelRule,
  database: IntegrationDatabase = db,
): Promise<boolean> {
  const task = await database.query.taskTable.findFirst({
    where: and(eq(taskTable.id, taskId), eq(taskTable.projectId, projectId)),
    columns: { id: true },
  });
  if (!task) return false;
  if (rule.mode === "all") return true;
  const project = await database.query.projectTable.findFirst({
    where: eq(projectTable.id, projectId),
    columns: { workspaceId: true },
  });
  if (!project) return false;
  const { predicate } = await outgoingPredicate(
    project.workspaceId,
    rule,
    database,
  );
  const [matching] = await database
    .select({ id: taskTable.id })
    .from(taskTable)
    .where(
      and(
        eq(taskTable.id, taskId),
        eq(taskTable.projectId, projectId),
        predicate,
      ),
    );
  return !!matching;
}

export async function canSyncTask(
  taskId: string,
  integrationId: string,
  database: IntegrationDatabase = db,
  expectedConfig?: string,
  purpose?: "restore-reservation" | RestoreAttempt,
): Promise<boolean> {
  const integration = await database.query.integrationTable.findFirst({
    where: and(
      eq(integrationTable.id, integrationId),
      activeIntegrationCondition(),
    ),
  });
  if (
    !integration?.isActive ||
    (expectedConfig !== undefined &&
      !sameConfig(integration.config, expectedConfig))
  )
    return false;
  const rules = readSyncRules(integration.config);
  const matches =
    !!rules &&
    (await taskMatchesRule(
      taskId,
      integration.projectId,
      rules.outgoing,
      database,
    ));
  const links = await database.query.externalLinkTable.findMany({
    where: and(
      eq(externalLinkTable.integrationId, integrationId),
      eq(externalLinkTable.taskId, taskId),
      eq(externalLinkTable.resourceType, "issue"),
    ),
  });
  if (!matches) {
    for (const link of links) {
      if (!isSyncPaused(link.metadata))
        await updateExternalLink(
          link.id,
          { metadata: { syncFilterPaused: true } },
          database,
        );
    }
    return false;
  }
  return !links.some((link) => {
    if (integration.type !== "github" || purpose === "restore-reservation")
      return isSyncPaused(link.metadata);
    const metadata = parseLinkMetadata(link.metadata, {
      externalLinkId: link.id,
      source: "issue_eligibility",
    });
    if (metadata.syncFilterPaused === true) return true;
    if (
      metadata.syncRestored !== true ||
      metadata.syncInitializationPending !== true
    )
      return false;
    // Verification belongs to the current call only. A crashed worker must
    // never leave ordinary sync enabled for a still-pending reservation.
    if (!purpose) return true;
    const job = parseDeferredIssueEdit(metadata.deferredIssueEdit);
    return (
      purpose.link.id !== link.id ||
      purpose.link.externalId !== link.externalId ||
      purpose.binding.id !== integration.id ||
      metadata.syncRestoreRepositoryId !== String(purpose.repositoryId) ||
      !job ||
      !isRestoreRetry(job) ||
      job.id !== purpose.jobId ||
      job.scope !== issueEditScope(integration)
    );
  });
}
