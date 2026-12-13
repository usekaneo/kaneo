import type { IssueWrite } from "../../sync/issue-write";
import type { Octokit } from "octokit";
import { githubRetryAt } from "./restore-retry";

const labelColors: Record<string, string> = {
  "priority:low": "0EA5E9",
  "priority:medium": "EAB308",
  "priority:high": "F97316",
  "priority:urgent": "EF4444",
  "status:to-do": "6B7280",
  "status:in-progress": "3B82F6",
  "status:in-review": "8B5CF6",
  "status:done": "10B981",
  "status:planned": "8B5CF6",
  "status:archived": "6B7280",
};

export function getLabelColor(labelName: string): string {
  return labelColors[labelName] || "6B7280";
}

export async function ensureLabelsExist(
  octokit: Octokit,
  owner: string,
  repo: string,
  labels: string[],
  requireSuccess = false,
  write: IssueWrite = (send) => send(),
) {
  for (const labelName of labels) {
    try {
      await octokit.rest.issues.getLabel({
        owner,
        repo,
        name: labelName,
      });
    } catch (error) {
      // A throttled label lookup is not evidence that the label is missing.
      if (
        githubRetryAt(error) ||
        (requireSuccess &&
          (error as { status?: number } | null)?.status !== 404)
      )
        throw error;
      try {
        const color = getLabelColor(labelName);
        await write(() =>
          octokit.rest.issues.createLabel({
            owner,
            repo,
            name: labelName,
            color,
          }),
        );
      } catch (createError) {
        if (requireSuccess) throw createError;
        console.error("Failed to create GitHub label");
      }
    }
  }
}

export async function addLabelsToIssue(
  octokit: Octokit,
  owner: string,
  repo: string,
  issueNumber: number,
  labels: string[],
  requireSuccess = false,
  write: IssueWrite = (send) => send(),
) {
  try {
    await ensureLabelsExist(
      octokit,
      owner,
      repo,
      labels,
      requireSuccess,
      write,
    );

    await write(() =>
      octokit.rest.issues.addLabels({
        owner,
        repo,
        issue_number: issueNumber,
        labels,
      }),
    );
  } catch (error) {
    if (requireSuccess) throw error;
    console.error("Failed to add labels to GitHub issue");
  }
}

export async function removeLabel(
  octokit: Octokit,
  owner: string,
  repo: string,
  issueNumber: number,
  labelName: string,
  write: IssueWrite = (send) => send(),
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
    if (
      typeof error === "object" &&
      error !== null &&
      "status" in error &&
      error.status === 404
    ) {
      return;
    }

    throw error;
  }
}
