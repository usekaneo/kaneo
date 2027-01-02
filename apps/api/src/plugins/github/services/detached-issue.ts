import { randomUUID } from "node:crypto";
import { and, eq, inArray, sql } from "drizzle-orm";
import { HTTPException } from "hono/http-exception";
import db from "../../../database";
import {
  detachedGithubIssueTable,
  externalLinkTable,
  integrationTable,
  projectTable,
  taskTable,
} from "../../../database/schema";
import { activeIntegrationCondition } from "../../active-integration-condition";
import { canSyncTask } from "../../sync/eligibility";
import { canCreateIssue } from "../../sync/issue-repository";
import { lockIssueCreationForMove } from "../../sync/lease";
import { isSyncPaused } from "../../sync/rules";
import { sameConfig } from "../../sync/same-config";
import type { PluginContext } from "../../types";
import { type GitHubConfig, hasVerifiedGitHubBinding } from "../config";
import { parseLinkMetadata } from "../utils/parse-link-metadata";
import { issueEditScope } from "../utils/deferred-issue-edit";
import { queueGithubMove } from "./queue-github-move";
import { createExternalLink, findExternalLink } from "./link-manager";
import { moveDestination } from "./move-destination";

type Transaction = Parameters<Parameters<typeof db.transaction>[0]>[0];

export async function prepareGithubMove(
  tx: Transaction,
  taskId: string,
  sourceId: string,
  destinationId: string,
) {
  // Imports lock the integration before allocating a task number. Lock both
  // ends in a stable order so opposite moves follow the same order too.
  const bindings = await tx
    .select()
    .from(integrationTable)
    .where(
      and(
        eq(integrationTable.type, "github"),
        inArray(integrationTable.projectId, [sourceId, destinationId]),
      ),
    )
    .orderBy(integrationTable.id)
    .for("update");
  for (const source of bindings)
    if (source.projectId === sourceId) await detachIssues(tx, taskId, source);
  const destination = await moveDestination(
    tx,
    taskId,
    bindings.filter((row) => row.projectId === destinationId),
  );
  await queueGithubMove(tx, taskId, destinationId, destination?.id);
}

async function detachIssues(
  tx: Transaction,
  taskId: string,
  source: typeof integrationTable.$inferSelect,
) {
  if (!(await lockIssueCreationForMove(tx, source.id, taskId)))
    throw new HTTPException(409, {
      message: "GitHub is synchronizing this task. Retry the move shortly.",
    });

  let config: GitHubConfig;
  try {
    config = JSON.parse(source.config);
    if (!hasVerifiedGitHubBinding(config)) return;
  } catch {
    return;
  }
  const links = await tx
    .select()
    .from(externalLinkTable)
    .where(
      and(
        eq(externalLinkTable.taskId, taskId),
        eq(externalLinkTable.integrationId, source.id),
        eq(externalLinkTable.resourceType, "issue"),
      ),
    );
  for (const link of links) {
    if (
      !/^[1-9]\d*$/.test(link.externalId) ||
      !Number.isSafeInteger(Number(link.externalId))
    )
      continue;
    const { createdFrom, syncRestoreRepositoryId, syncRestored } =
      parseLinkMetadata<{
        createdFrom: string;
        syncRestoreRepositoryId: unknown;
        syncRestored: boolean;
      }>(link.metadata, {
        externalLinkId: link.id,
        source: "task_move",
      });
    // A reconfigured integration cannot prove the identity of a restored link.
    const repositoryId =
      syncRestored === true
        ? syncRestoreRepositoryId
        : String(config.repositoryId);
    if (
      typeof repositoryId !== "string" ||
      !/^[1-9]\d*$/.test(repositoryId) ||
      !Number.isSafeInteger(Number(repositoryId))
    )
      continue;
    // Keep only the identity and pause state. A previous project's issue text,
    // comments, tokens and outbound jobs must never travel with the task.
    await tx
      .insert(detachedGithubIssueTable)
      .values({
        taskId,
        repositoryId,
        issueNumber: link.externalId,
        createdFrom:
          createdFrom &&
          ["kaneo", "github", "github-import"].includes(createdFrom)
            ? createdFrom
            : null,
        paused:
          repositoryId !== String(config.repositoryId) ||
          isSyncPaused(link.metadata),
      })
      .onConflictDoNothing();
  }
}

export async function isDetachedGithubIssue(
  tx: Transaction,
  workspaceId: string,
  repositoryId: number,
  issueNumber: number,
) {
  // Derive the workspace from the task so a project transfer cannot leave a
  // stale reservation in the old workspace or hide an unrelated tenant's issue.
  const [reservation] = await tx
    .select({ taskId: taskTable.id })
    .from(detachedGithubIssueTable)
    .innerJoin(taskTable, eq(taskTable.id, detachedGithubIssueTable.taskId))
    .innerJoin(projectTable, eq(projectTable.id, taskTable.projectId))
    .where(
      and(
        eq(projectTable.workspaceId, workspaceId),
        eq(detachedGithubIssueTable.repositoryId, String(repositoryId)),
        eq(detachedGithubIssueTable.issueNumber, String(issueNumber)),
      ),
    )
    .limit(1);
  return !!reservation;
}

export function detachedGithubTask(repositoryId: number) {
  return sql<boolean>`exists (
    select 1 from ${detachedGithubIssueTable} history
    where history.task_id = ${taskTable.id} and history.repository_id = ${String(repositoryId)}
  )`;
}

// Undefined means this task needs a new issue. Null means its old issue is
// ambiguous or already claimed, so creating a replacement would be unsafe.
export async function restoreGithubIssue(
  taskId: string,
  context: PluginContext,
) {
  const config = context.config as GitHubConfig;
  if (!hasVerifiedGitHubBinding(config)) return null;
  const where = and(
    eq(detachedGithubIssueTable.taskId, taskId),
    eq(detachedGithubIssueTable.repositoryId, String(config.repositoryId)),
  );
  const history = await db
    .select()
    .from(detachedGithubIssueTable)
    .where(where)
    .limit(2);
  if (!history.length) return;
  const [issue] = history;
  if (!issue || history.length !== 1) return null;
  return db.transaction(async (tx) => {
    const [binding] = await tx
      .select()
      .from(integrationTable)
      .where(
        and(
          eq(integrationTable.id, context.integrationId),
          eq(integrationTable.projectId, context.projectId),
          eq(integrationTable.type, "github"),
          activeIntegrationCondition(),
        ),
      )
      .for("update");
    await tx
      .select({ id: taskTable.id })
      .from(taskTable)
      .where(eq(taskTable.id, taskId))
      .for("no key update");
    if (
      !binding ||
      !sameConfig(binding.config, JSON.stringify(config)) ||
      !(await canSyncTask(taskId, binding.id, tx, binding.config)) ||
      (await findExternalLink(binding.id, "issue", issue.issueNumber, tx)) ||
      // Another repository of this project may already have the task's issue.
      !(await canCreateIssue(taskId, binding.id, tx))
    )
      return null;
    const metadata = {
      createdFrom: issue.createdFrom,
      syncFilterPaused: issue.paused,
      syncInitializationPending: !issue.paused,
      syncRestored: true,
      syncRestoreRepositoryId: String(config.repositoryId),
      // Commit the retry with the link before the first provider call. The
      // existing bounded worker can then finish even if this process exits.
      ...(issue.paused
        ? {}
        : {
            deferredIssueEdit: {
              id: randomUUID(),
              fields: [],
              repairFields: ["state"],
              scope: issueEditScope(binding),
            },
          }),
    };
    const link = await createExternalLink(
      {
        taskId,
        integrationId: binding.id,
        resourceType: "issue",
        externalId: issue.issueNumber,
        url: `https://github.com/${encodeURIComponent(config.repositoryOwner)}/${encodeURIComponent(config.repositoryName)}/issues/${issue.issueNumber}`,
        metadata,
      },
      tx,
    );
    await tx.delete(detachedGithubIssueTable).where(where);
    return {
      ...link,
      externalId: issue.issueNumber,
      metadata: JSON.stringify(metadata),
    };
  });
}
