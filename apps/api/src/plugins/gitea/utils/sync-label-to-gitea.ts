import { dispatchIssueWrite } from "../../sync/dispatch-issue-write";
import { toHexColor } from "../../sync/label-colors";
import { findLabelSyncIssue } from "../../sync/label-sync-issue";
import type { GiteaConfig } from "../config";
import { createGiteaClient } from "./gitea-api";

async function getGiteaIssueContext(taskId: string) {
  const issue = await findLabelSyncIssue(taskId, "gitea");
  if (!issue) return null;
  const config = issue.config as GiteaConfig;
  if (!config.accessToken || !config.baseUrl) return null;
  return { ...issue, config, client: createGiteaClient(config) };
}

export async function syncLabelToGitea(
  taskId: string,
  labelName: string,
  labelColor: string,
) {
  const ctx = await getGiteaIssueContext(taskId);
  if (!ctx) return;

  const { client, config, issueNumber } = ctx;
  const color = toHexColor(labelColor);

  const labels = await client.listLabels(
    config.repositoryOwner,
    config.repositoryName,
  );
  let label = labels.find((l) => l.name === labelName);

  if (!label) {
    try {
      const created = await dispatchIssueWrite(
        ctx.externalLink,
        ctx.expectedConfig,
        () =>
          client.createLabel(
            config.repositoryOwner,
            config.repositoryName,
            labelName,
            color,
          ),
      );
      if (!created) return;
      label = created.value;
    } catch {
      console.error("Failed to create a Gitea label", {
        integrationId: ctx.externalLink.integrationId,
      });
      return;
    }
  }

  try {
    const issue = await client.getIssue(
      config.repositoryOwner,
      config.repositoryName,
      issueNumber,
    );
    const existingIds = (issue.labels ?? []).map((l) => l.id);
    if (existingIds.includes(label.id)) {
      return;
    }
    const labelId = label.id;
    await dispatchIssueWrite(ctx.externalLink, ctx.expectedConfig, () =>
      client.addLabelsToIssue(
        config.repositoryOwner,
        config.repositoryName,
        issueNumber,
        [labelId],
      ),
    );
  } catch {
    console.error("Failed to add a Gitea issue label", {
      integrationId: ctx.externalLink.integrationId,
    });
  }
}

export async function removeLabelFromGitea(taskId: string, labelName: string) {
  const ctx = await getGiteaIssueContext(taskId);
  if (!ctx) return;

  const { client, config, issueNumber } = ctx;

  const labels = await client.listLabels(
    config.repositoryOwner,
    config.repositoryName,
  );
  const label = labels.find((l) => l.name === labelName);
  if (!label) return;

  try {
    await dispatchIssueWrite(ctx.externalLink, ctx.expectedConfig, () =>
      client.removeLabelFromIssue(
        config.repositoryOwner,
        config.repositoryName,
        issueNumber,
        label.id,
      ),
    );
  } catch {
    console.error("Failed to remove a Gitea issue label", {
      integrationId: ctx.externalLink.integrationId,
    });
  }
}
