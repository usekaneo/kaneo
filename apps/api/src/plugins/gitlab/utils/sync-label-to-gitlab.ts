import { dispatchIssueWrite } from "../../sync/dispatch-issue-write";
import { toHexColor } from "../../sync/label-colors";
import { findLabelSyncIssue } from "../../sync/label-sync-issue";
import type { GitlabConfig } from "../config";
import { createGitlabClient } from "./gitlab-api";

async function getGitlabIssueContext(taskId: string) {
  const issue = await findLabelSyncIssue(taskId, "gitlab");
  if (!issue) return null;
  const config = issue.config as GitlabConfig;
  if (!config.accessToken || !config.baseUrl) return null;
  return { ...issue, config, client: createGitlabClient(config) };
}

function containsTaskFieldLabel(labelName: string) {
  // GitLab interprets add_labels/remove_labels as comma-separated names.
  return labelName.split(",").some((name) => {
    const label = name.trim();
    return label.startsWith("priority:") || label.startsWith("status:");
  });
}

export async function syncLabelToGitlab(
  taskId: string,
  labelName: string,
  labelColor: string,
) {
  // These labels drive task fields on the webhook return path. Ordinary label
  // permissions must not grant the ability to update status or priority.
  if (containsTaskFieldLabel(labelName)) return;
  const ctx = await getGitlabIssueContext(taskId);
  if (!ctx) return;

  const { client, config, issueNumber } = ctx;

  const labels = await client.listLabels(config.projectPath);

  if (!labels.some((l) => l.name === labelName)) {
    try {
      const created = await dispatchIssueWrite(
        ctx.externalLink,
        ctx.expectedConfig,
        () =>
          client.createLabel(
            config.projectPath,
            labelName,
            toHexColor(labelColor),
          ),
      );
      if (!created) return;
    } catch {
      console.error("Failed to create a GitLab label", {
        integrationId: ctx.externalLink.integrationId,
      });
      return;
    }
  }

  try {
    const issue = await client.getIssue(config.projectPath, issueNumber);
    if (issue.labels?.includes(labelName)) {
      return;
    }
    await dispatchIssueWrite(ctx.externalLink, ctx.expectedConfig, () =>
      client.updateIssue(config.projectPath, issueNumber, {
        add_labels: labelName,
      }),
    );
  } catch {
    console.error("Failed to add a GitLab issue label", {
      integrationId: ctx.externalLink.integrationId,
    });
  }
}

export async function removeLabelFromGitlab(taskId: string, labelName: string) {
  if (containsTaskFieldLabel(labelName)) return;
  const ctx = await getGitlabIssueContext(taskId);
  if (!ctx) return;

  const { client, config, issueNumber } = ctx;

  try {
    await dispatchIssueWrite(ctx.externalLink, ctx.expectedConfig, () =>
      client.updateIssue(config.projectPath, issueNumber, {
        remove_labels: labelName,
      }),
    );
  } catch {
    console.error("Failed to remove a GitLab issue label", {
      integrationId: ctx.externalLink.integrationId,
    });
  }
}
