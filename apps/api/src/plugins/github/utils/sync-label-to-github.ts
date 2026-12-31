import { isMissingLabel } from "./labels";
import { dispatchIssueWrite } from "../../sync/dispatch-issue-write";
import { toHexColor } from "../../sync/label-colors";
import { findLabelSyncIssue } from "../../sync/label-sync-issue";
import { type GitHubConfig, hasVerifiedGitHubBinding } from "../config";
import { getVerifiedInstallationOctokit } from "./github-app";

async function getGitHubContext(taskId: string) {
  const issue = await findLabelSyncIssue(taskId, "github");
  if (!issue) return null;
  const config = issue.config as GitHubConfig;
  if (!hasVerifiedGitHubBinding(config) || !config.installationId) {
    return null;
  }

  let octokit: Awaited<ReturnType<typeof getVerifiedInstallationOctokit>>;
  try {
    octokit = await getVerifiedInstallationOctokit(config);
  } catch {
    return null;
  }

  return {
    ...issue,
    octokit,
    owner: config.repositoryOwner,
    repo: config.repositoryName,
  };
}

export async function syncLabelToGitHub(
  taskId: string,
  labelName: string,
  labelColor: string,
) {
  const ctx = await getGitHubContext(taskId);
  if (!ctx) return;

  const { octokit, owner, repo, issueNumber } = ctx;
  const color = toHexColor(labelColor);

  try {
    await octokit.rest.issues.getLabel({
      owner,
      repo,
      name: labelName,
    });
  } catch (error) {
    if (!isMissingLabel(error)) return;
    try {
      const created = await dispatchIssueWrite(
        ctx.externalLink,
        ctx.expectedConfig,
        () =>
          octokit.rest.issues.createLabel({
            owner,
            repo,
            name: labelName,
            color,
          }),
      );
      if (!created) return;
    } catch {
      console.error("Failed to create a GitHub label", {
        integrationId: ctx.externalLink.integrationId,
      });
      return;
    }
  }

  try {
    await dispatchIssueWrite(ctx.externalLink, ctx.expectedConfig, () =>
      octokit.rest.issues.addLabels({
        owner,
        repo,
        issue_number: issueNumber,
        labels: [labelName],
      }),
    );
  } catch {
    console.error("Failed to add a GitHub issue label", {
      integrationId: ctx.externalLink.integrationId,
    });
  }
}

export async function removeLabelFromGitHub(taskId: string, labelName: string) {
  const ctx = await getGitHubContext(taskId);
  if (!ctx) return;

  const { octokit, owner, repo, issueNumber } = ctx;

  try {
    await dispatchIssueWrite(ctx.externalLink, ctx.expectedConfig, () =>
      octokit.rest.issues.removeLabel({
        owner,
        repo,
        issue_number: issueNumber,
        name: labelName,
      }),
    );
  } catch {
    console.error("Failed to remove a GitHub issue label", {
      integrationId: ctx.externalLink.integrationId,
    });
  }
}
