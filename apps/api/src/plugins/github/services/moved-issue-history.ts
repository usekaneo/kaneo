import { and, eq, sql } from "drizzle-orm";
import db from "../../../database";
import {
  externalLinkTable,
  githubTaskIssueHistoryTable,
  integrationTable,
  projectTable,
} from "../../../database/schema";
import { activeIntegrationCondition } from "../../active-integration-condition";
import { setTimeout as delay } from "node:timers/promises";
import { githubRestoreRateLimitDelay } from "../utils/restore-rate-limit";
import { isTransientProviderError } from "../../sync/transient-provider-error";
import { canSyncTask } from "../../sync/eligibility";
import { confirmedFieldLabels } from "../../sync/field-labels";
import { sameConfig } from "../../sync/same-config";
import type { PluginContext, TaskCreatedEvent } from "../../types";
import { type GitHubConfig, hasVerifiedGitHubBinding } from "../config";
import type { getVerifiedInstallationOctokit } from "../utils/github-app";
import { parseLinkMetadata } from "../utils/parse-link-metadata";
import type { IntegrationDatabase } from "./integration-task-scope";
import { createExternalLink, findExternalLink } from "./link-manager";

export async function lockGithubIssueHistory(
  tx: IntegrationDatabase,
  workspaceId: string,
  repositoryId: string,
  issueNumber: string,
) {
  const key = JSON.stringify([
    "github-issue-history",
    workspaceId,
    repositoryId,
    issueNumber,
  ]);
  await tx.execute(
    sql`select pg_advisory_xact_lock(hashtextextended(${key}, 0))`,
  );
}

export async function rememberGithubIssues(
  tx: IntegrationDatabase,
  taskId: string,
  source: { id: string; workspaceId: string },
) {
  const links = await tx
    .select({ link: externalLinkTable, config: integrationTable.config })
    .from(externalLinkTable)
    .innerJoin(
      integrationTable,
      eq(integrationTable.id, externalLinkTable.integrationId),
    )
    .where(
      and(
        eq(externalLinkTable.taskId, taskId),
        eq(externalLinkTable.resourceType, "issue"),
        eq(integrationTable.projectId, source.id),
        eq(integrationTable.type, "github"),
      ),
    );
  for (const { link, config: raw } of links) {
    let config: GitHubConfig;
    try {
      config = JSON.parse(raw) as GitHubConfig;
      if (!config || !hasVerifiedGitHubBinding(config)) continue;
    } catch {
      continue;
    }
    if (
      !/^[1-9][0-9]*$/.test(link.externalId) ||
      !Number.isSafeInteger(Number(link.externalId))
    )
      continue;
    const { createdFrom } = parseLinkMetadata<{ createdFrom: string }>(
      link.metadata,
      { externalLinkId: link.id, source: "task_move" },
    );
    await lockGithubIssueHistory(
      tx,
      source.workspaceId,
      String(config.repositoryId),
      link.externalId,
    );
    await tx
      .insert(githubTaskIssueHistoryTable)
      .values({
        taskId,
        workspaceId: source.workspaceId,
        repositoryId: String(config.repositoryId),
        issueNumber: link.externalId,
        createdFrom:
          createdFrom === "github" || createdFrom === "kaneo"
            ? createdFrom
            : null,
      })
      .onConflictDoNothing();
  }
}

async function movedIssueHistory(
  event: TaskCreatedEvent,
  context: PluginContext,
  config: GitHubConfig,
) {
  const project = await db.query.projectTable.findFirst({
    where: eq(projectTable.id, context.projectId),
    columns: { workspaceId: true },
  });
  if (!project) return;
  const scope = and(
    eq(githubTaskIssueHistoryTable.taskId, event.taskId),
    eq(githubTaskIssueHistoryTable.workspaceId, project.workspaceId),
    eq(githubTaskIssueHistoryTable.repositoryId, String(config.repositoryId)),
  );
  const prior = await db
    .select()
    .from(githubTaskIssueHistoryTable)
    .where(scope);
  return { project, scope, prior };
}

export async function hasMovedGithubIssue(
  event: TaskCreatedEvent,
  context: PluginContext,
  config: GitHubConfig,
) {
  return Boolean(
    (await movedIssueHistory(event, context, config))?.prior.length,
  );
}

export async function restoreMovedGithubIssue(
  event: TaskCreatedEvent,
  context: PluginContext,
  config: GitHubConfig,
  octokit: Awaited<ReturnType<typeof getVerifiedInstallationOctokit>>,
): Promise<boolean> {
  const historyScope = await movedIssueHistory(event, context, config);
  if (!historyScope) return true;
  const { project, scope, prior } = historyScope;
  if (!prior.length) return false;
  // Ambiguous or unavailable history must not cause a new remote issue.
  if (prior.length !== 1) return true;
  const history = prior[0]!;
  const readIssue = async () => {
    for (let attempt = 0; ; attempt++) {
      if (
        !(await canSyncTask(
          event.taskId,
          context.integrationId,
          undefined,
          JSON.stringify(config),
        ))
      )
        return;
      try {
        return (
          await octokit.rest.issues.get({
            owner: config.repositoryOwner,
            repo: config.repositoryName,
            issue_number: Number(history.issueNumber),
            request: { timeout: 10_000 },
          })
        ).data;
      } catch (error) {
        if (
          !isTransientProviderError(error) ||
          githubRestoreRateLimitDelay(error) !== undefined ||
          attempt >= 2
        )
          throw error;
        await delay(250 * 2 ** attempt);
      }
    }
  };
  const issue = await readIssue();
  if (!issue) return true;
  if (issue.pull_request || String(issue.number) !== history.issueNumber)
    return true;

  await db.transaction(async (tx) => {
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
    if (!binding || !sameConfig(binding.config, JSON.stringify(config))) return;
    const [currentProject] = await tx
      .select({ id: projectTable.id })
      .from(projectTable)
      .where(
        and(
          eq(projectTable.id, context.projectId),
          eq(projectTable.workspaceId, project.workspaceId),
        ),
      )
      .for("key share");
    if (!currentProject || !(await canSyncTask(event.taskId, binding.id, tx)))
      return;
    await lockGithubIssueHistory(
      tx,
      project.workspaceId,
      String(config.repositoryId),
      history.issueNumber,
    );
    const occupied = await findExternalLink(
      binding.id,
      "issue",
      history.issueNumber,
      tx,
    );
    if (occupied && occupied.taskId !== event.taskId) {
      console.warn("GitHub issue history conflicts with an existing link", {
        taskId: event.taskId,
        integrationId: binding.id,
        issueNumber: history.issueNumber,
      });
      return;
    }
    if (!occupied) {
      await createExternalLink(
        {
          taskId: event.taskId,
          integrationId: binding.id,
          resourceType: "issue",
          externalId: history.issueNumber,
          url: issue.html_url,
          title: issue.title,
          metadata: {
            state: issue.state,
            syncInitializationPending: true,
            syncRestoredStateOnly: true,
            ...(history.createdFrom
              ? { createdFrom: history.createdFrom }
              : {}),
            ...confirmedFieldLabels(issue.labels),
          },
        },
        tx,
      );
    }
    await tx.delete(githubTaskIssueHistoryTable).where(scope);
  });
  return true;
}
