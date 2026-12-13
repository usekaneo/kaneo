import {
  initializeTaskIssue,
  isIssueInitializationPending,
} from "../../sync/initialize-task-issue";
import { canSyncTask } from "../../sync/eligibility";
import { withTaskSyncCreation } from "../../sync/create-task-issue";
import { createIssueOnce } from "../../sync/create-issue-once";
import { issueSyncFailure } from "../../sync/issue-sync-failure";
import { syncTaskFieldLabels } from "../../sync/sync-task-field-labels";
import { eq } from "drizzle-orm";
import db from "../../../database";
import { projectTable } from "../../../database/schema";
import type { PluginContext, TaskCreatedEvent } from "../../types";
import { type GitHubConfig, hasVerifiedGitHubBinding } from "../config";
import { restoreGithubIssue } from "../services/detached-issue";
import {
  getOriginalGithubIssue,
  syncRestoredIssue,
  UnavailableGithubIssue,
} from "../services/sync-restored-issue";
import {
  finishIssueRestore,
  prepareIssueRestore,
  type RestoreAttempt,
} from "../services/restore-issue-job";
import { parseLinkMetadata } from "../utils/parse-link-metadata";
import { githubRetryAt } from "../utils/restore-retry";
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

  let stage = "issue_link";
  let restore: RestoreAttempt | undefined;
  try {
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
    if (existingLink && progress?.syncRestored === true) {
      restore = await prepareIssueRestore(
        {
          id: existingLink.id,
          taskId: event.taskId,
          externalId: existingLink.externalId,
        },
        {
          id: context.integrationId,
          projectId: context.projectId,
          type: "github",
          config: JSON.stringify(config),
        },
      );
      if (!restore) return;
    }

    stage = "repository_verification";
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
      stage = "issue_creation";
      const createdIssue = await createIssueOnce(
        context,
        event.taskId,
        async () =>
          (
            await octokit.rest.issues.create({
              owner: repositoryOwner,
              repo: repositoryName,
              title: formatIssueTitle(event.title),
              body: formatIssueBody(event.description, event.taskId),
            })
          ).data,
        (issue) => issue.number,
        (number) => {
          stage = "issue_recovery";
          return getOriginalGithubIssue(octokit, config, number);
        },
      );

      stage = "issue_link";
      createdLink = await createExternalLink({
        taskId: event.taskId,
        integrationId: context.integrationId,
        resourceType: "issue",
        externalId: createdIssue.number.toString(),
        url: createdIssue.html_url,
        title: createdIssue.title,
        metadata: {
          state: createdIssue.state,
          createdFrom: "kaneo",
          syncFieldLabels: [],
          syncInitializationPending: true,
          syncCreatedText: {
            title: event.title,
            description: event.description ?? "",
          },
        },
      });
      issueNumber = createdIssue.number;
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
      if (!restore)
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
    if (restore) {
      stage = "restore_issue";
      if (
        !(await syncRestoredIssue(event.taskId, context, restore.link, octokit))
      )
        throw new Error("Restored issue changed during synchronization");
      stage = "restore_status_labels";
      if ((await syncLabels("status")) === undefined)
        throw new Error("Restored labels changed during synchronization");
      stage = "restore_commit";
      await finishIssueRestore(restore);
      return;
    }

    stage = "issue_initialization";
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
    const failure = issueSyncFailure(error, stage);
    console.error("GitHub issue synchronization failed", {
      ...failure,
      integrationId: context.integrationId,
      taskId: event.taskId,
    });
    if (restore)
      await finishIssueRestore(restore, {
        unavailable:
          error instanceof UnavailableGithubIssue ||
          (stage === "restore_issue" && failure.category === "not_found"),
        retryAt: githubRetryAt(error),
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
