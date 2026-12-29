import { dispatchIssueWrite } from "../../sync/dispatch-issue-write";
import { canSyncTask } from "../../sync/eligibility";
import type { PluginContext, TaskCommentCreatedEvent } from "../../types";
import { type GitHubConfig, hasVerifiedGitHubBinding } from "../config";
import { findExternalLinkByTaskAndType } from "../services/link-manager";
import {
  getGithubApp,
  getVerifiedInstallationOctokit,
} from "../utils/github-app";

export async function handleTaskCommentCreated(
  event: TaskCommentCreatedEvent,
  context: PluginContext,
): Promise<void> {
  if (
    !(await canSyncTask(
      event.taskId,
      context.integrationId,
      undefined,
      JSON.stringify(context.config),
    ))
  )
    return;

  const githubApp = await getGithubApp();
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

  if (!existingLink) {
    return;
  }

  try {
    const octokit = await getVerifiedInstallationOctokit(config);

    const issueNumber = Number.parseInt(existingLink.externalId, 10);

    await dispatchIssueWrite(existingLink, JSON.stringify(context.config), () =>
      octokit.rest.issues.createComment({
        owner: repositoryOwner,
        repo: repositoryName,
        issue_number: issueNumber,
        body: event.comment,
      }),
    );
  } catch (error) {
    console.error("Failed to create GitHub comment:", error);
  }
}
