import type { Octokit } from "octokit";
import type { IssueWrite } from "../../sync/issue-write";
import { getLabelColor } from "../../sync/label-colors";
import { githubRetryAt } from "./restore-retry";

export function isMissingLabel(error: unknown) {
  return (
    (error as { status?: number } | null)?.status === 404 &&
    !githubRetryAt(error)
  );
}

export async function addLabelsToIssue(
  octokit: Octokit,
  owner: string,
  repo: string,
  issueNumber: number,
  labels: string[],
  write: IssueWrite,
) {
  if (!labels.length) return;
  for (const name of labels) {
    try {
      await octokit.rest.issues.getLabel({ owner, repo, name });
    } catch (error) {
      if (!isMissingLabel(error)) throw error;
      await write(() =>
        octokit.rest.issues.createLabel({
          owner,
          repo,
          name,
          color: getLabelColor(name),
        }),
      );
    }
  }

  await write(() =>
    octokit.rest.issues.addLabels({
      owner,
      repo,
      issue_number: issueNumber,
      labels,
    }),
  );
}

export async function removeLabel(
  octokit: Octokit,
  owner: string,
  repo: string,
  issueNumber: number,
  labelName: string,
  write: IssueWrite,
) {
  try {
    await write(() =>
      octokit.rest.issues.removeLabel({
        owner,
        repo,
        issue_number: issueNumber,
        name: labelName,
      }),
    );
  } catch (error) {
    if ((error as { status?: number } | null)?.status !== 404) throw error;
  }
}
