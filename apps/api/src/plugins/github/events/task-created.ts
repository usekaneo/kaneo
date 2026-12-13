import {
  initializeTaskIssue,
  isIssueInitializationPending,
} from "../../sync/initialize-task-issue";
import { canSyncTask } from "../../sync/eligibility";
import { withTaskSyncCreation } from "../../sync/create-task-issue";
import { syncTaskFieldLabels } from "../../sync/sync-task-field-labels";
import { and, eq } from "drizzle-orm";
import db from "../../../database";
import { projectTable, taskTable } from "../../../database/schema";
import type { PluginContext, TaskCreatedEvent } from "../../types";
import { type GitHubConfig, hasVerifiedGitHubBinding } from "../config";
import {
  createExternalLink,
  updateExternalLink,
  findExternalLinkByTaskAndType,
} from "../services/link-manager";
import { formatIssueBody, formatIssueTitle } from "../utils/format";
import { taskLinkCommentExists } from "../services/task-link-comment-exists";
import { githubRestoreRateLimitDelay } from "../utils/restore-rate-limit";
import { isTransientProviderError } from "../../sync/transient-provider-error";
import { isStateSyncPaused } from "../../sync/state-sync-paused";
import { syncLatestTaskValue } from "../services/sync-latest-task-value";
import { isTaskInFinalState } from "../services/task-service";
import { parseLinkMetadata } from "../utils/parse-link-metadata";
import { setTimeout as delay } from "node:timers/promises";
import {
  hasMovedGithubIssue,
  restoreMovedGithubIssue,
} from "../services/moved-issue-history";
import {
  findGithubRestoreRetry,
  saveGithubRestoreRetry,
  deleteGithubRestoreRetry,
  type GithubRestoreRetry,
} from "../services/restore-retry-store";
import {
  getGithubApp,
  getVerifiedInstallationOctokit,
} from "../utils/github-app";
import { addLabelsToIssue, removeLabel } from "../utils/labels";

async function createTaskIssue(
  event: TaskCreatedEvent,
  context: PluginContext,
  retryOnly: boolean,
): Promise<void> {
  const githubApp = getGithubApp();
  if (!githubApp) {
    return;
  }

  const config = context.config as GitHubConfig;
  if (!hasVerifiedGitHubBinding(config)) return;
  const { repositoryOwner, repositoryName } = config;

  const existingLink = await findExternalLinkByTaskAndType(
    event.taskId,
    context.integrationId,
    "issue",
  );

  if (existingLink && !isIssueInitializationPending(existingLink)) return;

  let restoring = existingLink
    ? parseLinkMetadata<{ syncRestoredStateOnly?: boolean }>(
        existingLink.metadata,
        {
          externalLinkId: existingLink.id,
          source: "sync_initialization",
        },
      ).syncRestoredStateOnly === true
    : await hasMovedGithubIssue(event, context, config);
  if (retryOnly && !restoring) return;
  try {
    const octokit = await getVerifiedInstallationOctokit(config, true);

    if (
      !(await canSyncTask(
        event.taskId,
        context.integrationId,
        undefined,
        JSON.stringify(context.config),
      ))
    )
      return;

    let createdLink: { id: string; metadata?: string | null } | undefined =
      existingLink;
    let issueNumber = existingLink ? Number(existingLink.externalId) : 0;
    if (
      !existingLink &&
      restoring &&
      (await restoreMovedGithubIssue(event, context, config, octokit))
    ) {
      const restoredLink = await findExternalLinkByTaskAndType(
        event.taskId,
        context.integrationId,
        "issue",
      );
      if (!restoredLink) return;
      createdLink = restoredLink;
      issueNumber = Number(restoredLink.externalId);
    }
    if (!createdLink) {
      if (retryOnly) return;
      restoring = false;
      const createdIssue = await octokit.rest.issues.create({
        owner: repositoryOwner,
        repo: repositoryName,
        title: formatIssueTitle(event.title),
        body: formatIssueBody(event.description, event.taskId),
      });

      createdLink = await createExternalLink({
        taskId: event.taskId,
        integrationId: context.integrationId,
        resourceType: "issue",
        externalId: createdIssue.data.number.toString(),
        url: createdIssue.data.html_url,
        title: createdIssue.data.title,
        metadata: {
          state: createdIssue.data.state,
          createdFrom: "kaneo",
          syncFieldLabels: [],
          syncInitializationPending: true,
          syncCreatedText: {
            title: event.title,
            description: event.description ?? "",
          },
        },
      });
      issueNumber = createdIssue.data.number;
    }
    if (!createdLink) return;

    if (
      !(await canSyncTask(
        event.taskId,
        context.integrationId,
        undefined,
        JSON.stringify(context.config),
      ))
    ) {
      await updateExternalLink(createdLink.id, {
        metadata: { syncFilterPaused: true },
      });
      return;
    }

    if (
      parseLinkMetadata<{ syncRestoredStateOnly?: boolean }>(
        createdLink.metadata,
        {
          externalLinkId: createdLink.id,
          source: "sync_initialization",
        },
      ).syncRestoredStateOnly
    ) {
      restoring = true;
      const linkId = createdLink.id;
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
        const current = await findExternalLinkByTaskAndType(
          event.taskId,
          context.integrationId,
          "issue",
        );
        if (!current || current.id !== linkId) return;
        try {
          const readState = async () =>
            (
              await octokit.rest.issues.get({
                owner: repositoryOwner,
                repo: repositoryName,
                issue_number: issueNumber,
                request: { timeout: 10_000 },
              })
            ).data.state;
          const task = await db.query.taskTable.findFirst({
            where: and(
              eq(taskTable.id, event.taskId),
              eq(taskTable.projectId, context.projectId),
            ),
          });
          if (!task) return;
          const expected = { type: "github", config: JSON.stringify(config) };
          if (!isStateSyncPaused(task.status)) {
            const target = (await isTaskInFinalState(task)) ? "closed" : "open";
            const synchronized = await syncLatestTaskValue(
              task.id,
              task.projectId,
              { id: linkId, integrationId: context.integrationId },
              "state",
              target,
              async (value) =>
                (
                  await octokit.rest.issues.update({
                    owner: repositoryOwner,
                    repo: repositoryName,
                    issue_number: issueNumber,
                    state: value === "closed" ? "closed" : "open",
                    request: { timeout: 10_000 },
                  })
                ).data.updated_at,
              readState,
              expected,
              false,
              true,
            );
            if (!synchronized) {
              if (attempt >= 2) return;
              continue;
            }
          }
          await updateExternalLink(linkId, {
            metadata: {
              syncInitializationPending: false,
              syncRestoredStateOnly: false,
            },
          });
          return;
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
    }

    let comment: string | undefined;
    if (config.commentTaskLinkOnGitHubIssue !== false) {
      const project = await db.query.projectTable.findFirst({
        where: eq(projectTable.id, event.projectId),
      });
      if (project) {
        const clientUrl =
          process.env.KANEO_CLIENT_URL || "http://localhost:5173";
        const taskUrl = `${clientUrl}/dashboard/workspace/${project.workspaceId}/project/${event.projectId}/task/${event.taskId}`;
        comment = `[${project.slug.toUpperCase()}-${event.number}](${taskUrl})`;
      }
    }
    await initializeTaskIssue(event, context, createdLink, {
      text: async (field, value) =>
        (
          await octokit.rest.issues.update({
            owner: repositoryOwner,
            repo: repositoryName,
            issue_number: issueNumber,
            ...(field === "title"
              ? { title: formatIssueTitle(value) }
              : { body: formatIssueBody(value, event.taskId) }),
          })
        )?.data?.updated_at,
      state: async (value) =>
        (
          await octokit.rest.issues.update({
            owner: repositoryOwner,
            repo: repositoryName,
            issue_number: issueNumber,
            state: value === "closed" ? "closed" : "open",
          })
        )?.data?.updated_at,
      labels: () =>
        syncTaskFieldLabels(
          event.taskId,
          context,
          { id: createdLink.id, externalId: String(issueNumber) },
          "github",
          "initialization",
          async ({ add, remove }, write) => {
            for (const name of remove)
              await removeLabel(
                octokit,
                repositoryOwner,
                repositoryName,
                issueNumber,
                name,
                write,
              );
            await addLabelsToIssue(
              octokit,
              repositoryOwner,
              repositoryName,
              issueNumber,
              add,
              true,
              write,
            );
          },
        ),
      ...(comment
        ? {
            ...(existingLink
              ? {
                  commentExists: () =>
                    taskLinkCommentExists(
                      octokit,
                      repositoryOwner,
                      repositoryName,
                      issueNumber,
                      comment!,
                    ),
                }
              : {}),
            comment: () =>
              octokit.rest.issues.createComment({
                owner: repositoryOwner,
                repo: repositoryName,
                issue_number: issueNumber,
                body: comment!,
              }),
          }
        : {}),
    });
  } catch (error) {
    // Rate-limit waits must happen after both creation leases are released.
    if (restoring && githubRestoreRateLimitDelay(error) !== undefined)
      throw error;
    console.error("Failed to create GitHub issue:", error);
  }
}

export async function handleTaskCreated(
  event: TaskCreatedEvent,
  context: PluginContext,
  retry?: GithubRestoreRetry,
): Promise<void> {
  const config = context.config as GitHubConfig;
  if (!hasVerifiedGitHubBinding(config)) return;
  await withTaskSyncCreation(event, context, async (current) => {
    const pending = await findGithubRestoreRetry(
      current.taskId,
      context.integrationId,
    );
    const matches =
      pending &&
      pending.projectId === context.projectId &&
      pending.repositoryId === String(config.repositoryId);
    if (retry) {
      if (!pending || !matches || pending.revision !== retry.revision) return;
    } else if (matches) {
      // The durable worker owns delayed restoration; ordinary callbacks must
      // not bypass the provider's deadline.
      return;
    } else if (pending) {
      await deleteGithubRestoreRetry(pending);
    }
    try {
      await createTaskIssue(current, context, Boolean(retry));
    } catch (error) {
      const attempt = Math.min(retry?.attempt ?? 0, 6);
      const wait = githubRestoreRateLimitDelay(error, attempt);
      if (wait === undefined) throw error;
      // Persist before releasing the short creation lease to prevent a second
      // callback racing past the deadline. No rate-limit sleep holds a lease.
      await saveGithubRestoreRetry(
        current,
        context,
        Math.max(250, wait),
        attempt + 1,
      );
    }
  });
  if (retry) await deleteGithubRestoreRetry(retry);
}
