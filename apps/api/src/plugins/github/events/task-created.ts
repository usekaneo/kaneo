import {
  initializeTaskIssue,
  isIssueInitializationPending,
} from "../../sync/initialize-task-issue";
import { canSyncTask } from "../../sync/eligibility";
import { withTaskSyncCreation } from "../../sync/create-task-issue";
import { syncTaskFieldLabels } from "../../sync/sync-task-field-labels";
import { eq } from "drizzle-orm";
import db from "../../../database";
import { projectTable } from "../../../database/schema";
import type { PluginContext, TaskCreatedEvent } from "../../types";
import { type GitHubConfig, hasVerifiedGitHubBinding } from "../config";
import { restoreGithubIssue } from "../services/detached-issue";
import { syncRestoredIssue } from "../services/sync-restored-issue";
import { parseLinkMetadata } from "../utils/parse-link-metadata";
import { parseDeferredIssueEdit } from "../utils/deferred-issue-edit";
import { githubRetryAt, isRestoreRetry } from "../utils/restore-retry";
import {
  createExternalLink,
  updateExternalLink,
  findExternalLinkByTaskAndType,
} from "../services/link-manager";
import { formatIssueBody, formatIssueTitle } from "../utils/format";
import { taskLinkCommentExists } from "../services/task-link-comment-exists";
import {
  getGithubApp,
  getVerifiedInstallationOctokit,
} from "../utils/github-app";
import { addLabelsToIssue, removeLabel } from "../utils/labels";

async function createTaskIssue(
  event: TaskCreatedEvent,
  context: PluginContext,
): Promise<void> {
  const githubApp = getGithubApp();
  if (!githubApp) {
    return;
  }

  const config = context.config as GitHubConfig;
  if (!hasVerifiedGitHubBinding(config)) return;
  const { repositoryOwner, repositoryName } = config;

  const existingLink =
    (await findExternalLinkByTaskAndType(
      event.taskId,
      context.integrationId,
      "issue",
    )) ?? (await restoreGithubIssue(event.taskId, context));

  if (existingLink === null) return;
  if (existingLink && !isIssueInitializationPending(existingLink)) return;
  const progress = existingLink
    ? parseLinkMetadata(existingLink.metadata, {
        externalLinkId: existingLink.id,
        source: "issue_restoration",
      })
    : undefined;
  if (context.restoreOnly && progress?.syncRestored !== true) return;
  if (
    typeof progress?.syncRestoreAfter === "number" &&
    progress.syncRestoreAfter > Date.now()
  )
    return;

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
    if (!existingLink) {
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

    const syncLabels = (field: "initialization" | "status") =>
      syncTaskFieldLabels(
        event.taskId,
        context,
        { id: createdLink.id, externalId: String(issueNumber) },
        "github",
        field,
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
      );
    if (existingLink && progress?.syncRestored === true) {
      const job = parseDeferredIssueEdit(progress.deferredIssueEdit);
      if (
        (await syncRestoredIssue(
          event.taskId,
          context,
          existingLink,
          octokit,
        )) &&
        (await syncLabels("status")) !== undefined
      )
        await updateExternalLink(existingLink.id, {
          metadata: {
            syncInitializationPending: false,
            syncRestoreAfter: null,
          },
          ...(job && isRestoreRetry(job)
            ? { completeRestoredState: job.id }
            : {}),
        });
      return;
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
      labels: () => syncLabels("initialization"),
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
    if (existingLink && progress?.syncRestored === true) {
      const retryAt = githubRetryAt(error);
      if (retryAt)
        await updateExternalLink(existingLink.id, {
          metadata: { syncRestoreAfter: retryAt },
        });
    }
    console.error("GitHub issue synchronization failed", {
      integrationId: context.integrationId,
      taskId: event.taskId,
    });
  }
}

export async function handleTaskCreated(
  event: TaskCreatedEvent,
  context: PluginContext,
): Promise<void> {
  await withTaskSyncCreation(event, context, (current) =>
    createTaskIssue(current, context),
  );
}
