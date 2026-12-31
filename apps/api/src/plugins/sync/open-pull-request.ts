import type { ExternalActor } from "../../activity/external-actor";
import { publishEvent } from "../../events";
import { withIntegrationTask } from "../github/services/integration-task-scope";
import {
  createExternalLink,
  findExternalLink,
  updateExternalLink,
} from "../github/services/link-manager";
import { resolvePullRequestTask } from "../github/services/resolve-pull-request-task";
import { updateTaskStatus } from "../github/services/task-service";
import { withIntegrationLink } from "../github/services/with-integration-link";
import { parseLinkMetadata } from "../github/utils/parse-link-metadata";
import { resolveWorkflowColumnSlug } from "./resolve-workflow-column";
import { queueStatusChange } from "./status-change";
import type { WebhookIntegration } from "./webhook-integration";

export type PullRequestOpened = {
  action: string;
  pull_request: {
    number: number;
    title: string;
    body: string | null;
    html_url: string;
    state: string;
    draft?: boolean;
    merged?: boolean;
    head: { ref: string };
    user: { login?: string; username?: string } | null;
  };
};

export async function openPullRequest(
  integrations: WebhookIntegration[],
  { action, pull_request: pull }: PullRequestOpened,
  {
    provider,
    repositoryUrl,
    actor,
  }: {
    provider: "github" | "gitea";
    repositoryUrl: string;
    actor?: ExternalActor;
  },
) {
  const externalId = String(pull.number);
  const { title, html_url: url } = pull;
  const metadata = {
    state: pull.state,
    draft: pull.draft,
    merged: pull.merged,
    branch: pull.head.ref,
    author: pull.user?.login ?? pull.user?.username,
  };
  const candidates = [];
  for (const integration of integrations) {
    if (!integration.project) continue;
    const link = await findExternalLink(
      integration.id,
      "pull_request",
      externalId,
    );
    if (link) {
      // A reopened PR keeps its task even if its title or branch now points elsewhere.
      if (action !== "reopened" && action !== "ready_for_review") return;
      await withIntegrationLink(
        link,
        integration,
        async (db, afterCommit, locked) => {
          const previous = parseLinkMetadata(locked.metadata, {
            externalLinkId: locked.id,
            source: "pull_request_reopened",
          });
          if (
            previous.merged ||
            (action === "ready_for_review" && previous.state === "closed")
          )
            return;
          await updateExternalLink(
            locked.id,
            {
              title,
              url,
              metadata: { ...metadata, merged: false, mergedAt: null },
            },
            db,
          );
          afterCommit(() =>
            publishEvent("task.updated", {
              projectId: integration.projectId,
              taskId: locked.taskId,
            }),
          );
        },
        integration,
      );
      return;
    }
    const lookup = {
      integrationId: integration.id,
      projectId: integration.projectId,
      projectSlug: integration.project.slug,
      config: JSON.parse(integration.config) as Parameters<
        typeof resolvePullRequestTask
      >[0]["config"],
      repositoryUrl,
      pullRequest: pull,
    };
    const task = await resolvePullRequestTask(lookup);
    if (task) candidates.push({ integration, lookup, taskId: task.id });
  }
  const candidate = candidates[0];
  if (candidates.length !== 1 || !candidate) return;
  const { integration, lookup, taskId } = candidate;

  await withIntegrationTask(
    taskId,
    integration,
    async (database, afterCommit) => {
      const task = await resolvePullRequestTask({ ...lookup, database });
      if (task?.id !== taskId) return;
      if (
        await findExternalLink(
          integration.id,
          "pull_request",
          externalId,
          database,
        )
      )
        return;
      await createExternalLink(
        {
          taskId,
          integrationId: integration.id,
          resourceType: "pull_request",
          externalId,
          url,
          title,
          metadata,
        },
        database,
      );
      afterCommit(() =>
        publishEvent("task.updated", {
          projectId: integration.projectId,
          taskId,
        }),
      );
      const target = await resolveWorkflowColumnSlug(
        integration.projectId,
        provider,
        "pr_opened",
        null,
        database,
      );
      if (!target || task.status === target) return;
      const result = await updateTaskStatus(taskId, target, database, actor);
      queueStatusChange(afterCommit, result, integration.project.workspaceId);
    },
    integration,
  );
}
