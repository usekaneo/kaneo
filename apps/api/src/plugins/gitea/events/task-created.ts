import {
  initializeTaskIssue,
  isIssueInitializationPending,
} from "../../sync/initialize-task-issue";
import { canSyncTask } from "../../sync/eligibility";
import { withTaskSyncCreation } from "../../sync/create-task-issue";
import {
  createIssueOnce,
  issueCreationText,
} from "../../sync/create-issue-once";
import { issueSyncFailure } from "../../sync/issue-sync-failure";
import { syncTaskFieldLabels } from "../../sync/sync-task-field-labels";
import {
  createExternalLink,
  updateExternalLink,
  findExternalLinkByTaskAndType,
} from "../../github/services/link-manager";
import { formatIssueBody, formatIssueTitle } from "../../github/utils/format";
import type { PluginContext, TaskCreatedEvent } from "../../types";
import type { GiteaConfig } from "../config";
import { createGiteaClient } from "../utils/gitea-api";
import { addLabelsToIssueGitea, removeLabelGitea } from "../utils/labels";

async function createTaskIssue(
  event: TaskCreatedEvent,
  context: PluginContext,
): Promise<void> {
  const config = context.config as GiteaConfig;
  if (!config.baseUrl || !config.accessToken) {
    return;
  }

  const { repositoryOwner, repositoryName } = config;

  const existingLink = await findExternalLinkByTaskAndType(
    event.taskId,
    context.integrationId,
    "issue",
  );

  if (existingLink && !isIssueInitializationPending(existingLink)) return;

  let stage = "issue_initialization";
  try {
    const client = createGiteaClient(config);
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
      const creation = await createIssueOnce(
        context,
        event.taskId,
        () =>
          client.createIssue(repositoryOwner, repositoryName, {
            title: formatIssueTitle(event.title),
            body: formatIssueBody(event.description, event.taskId),
          }),
        (issue) => issue.number,
        async (number) => {
          stage = "issue_recovery";
          const issue = await client.getIssue(
            repositoryOwner,
            repositoryName,
            number,
          );
          if (issue.pull_request) throw new Error("Expected a Gitea issue");
          return issue;
        },
      );

      stage = "issue_link";
      const createdIssue = creation.issue;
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
          syncCreatedText: issueCreationText(event, creation),
          lastOutboundStateSyncAt: Date.now(),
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
      await updateExternalLink(createdLink.id, {
        metadata: { syncFilterPaused: true },
      });
      return;
    }

    stage = "issue_initialization";
    await initializeTaskIssue(event, context, createdLink, {
      text: async (field, value) =>
        (
          await client.updateIssue(
            repositoryOwner,
            repositoryName,
            issueNumber,
            field === "title"
              ? { title: formatIssueTitle(value) }
              : { body: formatIssueBody(value, event.taskId) },
          )
        )?.updated_at,
      state: async (value) =>
        (
          await client.updateIssue(
            repositoryOwner,
            repositoryName,
            issueNumber,
            {
              state: value === "closed" ? "closed" : "open",
            },
          )
        )?.updated_at,
      labels: () =>
        syncTaskFieldLabels(
          event.taskId,
          context,
          { id: createdLink.id, externalId: String(issueNumber) },
          "gitea",
          "initialization",
          async ({ add, remove }, write) => {
            for (const name of remove)
              await removeLabelGitea(config, issueNumber, name, write, true);
            await addLabelsToIssueGitea(config, issueNumber, add, true, write);
          },
        ),
    });
  } catch (error) {
    console.error("Gitea issue synchronization failed", {
      ...issueSyncFailure(error, stage),
      integrationId: context.integrationId,
      taskId: event.taskId,
    });
    if (context.expectedIssueReceipt)
      throw new Error("Issue receipt recovery failed");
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
