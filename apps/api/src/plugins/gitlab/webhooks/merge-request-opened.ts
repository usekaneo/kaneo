import { queueStatusChange } from "../../sync/status-change";
import { withIntegrationLink } from "../../github/services/with-integration-link";
import {
  withIntegrationTask,
  type IntegrationDatabase,
} from "../../github/services/integration-task-scope";
import { publishEvent } from "../../../events";
import {
  createExternalLink,
  findExternalLink,
  updateExternalLink,
} from "../../github/services/link-manager";
import {
  findTaskById,
  isTaskInFinalState,
  updateTaskStatus,
} from "../../github/services/task-service";
import { parseLinkMetadata } from "../../github/utils/parse-link-metadata";
import type { GitlabConfig } from "../config";
import { findAllIntegrationsByGitlabProject } from "../services/integration-lookup";
import { resolveMergeRequestTask } from "../services/resolve-merge-request-task";
import type { GitlabWebhookProject, GitlabWebhookUser } from "../utils/payload";
import { resolveWorkflowColumnSlug } from "../../sync/resolve-workflow-column";
import { gitlabActor } from "../utils/webhook-actor";

type MergeRequestOpenedPayload = {
  user?: GitlabWebhookUser | null;
  object_attributes: {
    iid: number;
    title: string;
    description: string | null;
    url: string;
    state: string;
    action?: string;
    draft?: boolean;
    source_branch?: string;
  };
  project: GitlabWebhookProject;
};

export async function handleGitlabMergeRequestOpened(
  payload: MergeRequestOpenedPayload,
  integrationId?: string,
  { moveTask = true }: { moveTask?: boolean } = {},
) {
  const mergeRequest = payload.object_attributes;
  const { project } = payload;
  const branchName = mergeRequest.source_branch;

  if (!branchName) {
    return;
  }

  const integrations = await findAllIntegrationsByGitlabProject(
    project,
    integrationId,
  );

  for (const integration of integrations) {
    if (!integration.project) {
      continue;
    }

    const config = JSON.parse(integration.config) as GitlabConfig;

    const existingLink = await findExternalLink(
      integration.id,
      "pull_request",
      mergeRequest.iid.toString(),
    );

    const linkedTask =
      existingLink && (await findTaskById(existingLink.taskId));
    if (existingLink && linkedTask?.projectId !== integration.projectId) {
      continue;
    }

    const task =
      linkedTask ||
      (await resolveMergeRequestTask({
        projectId: integration.projectId,
        projectSlug: integration.project.slug,
        config,
        mergeRequest: { ...mergeRequest, source_branch: branchName },
      }));

    if (!task) {
      continue;
    }

    const apply = async (
      database: IntegrationDatabase,
      afterCommit: (effect: () => Promise<void>) => void,
      lockedLink?: { metadata: string | null },
    ) => {
      const currentTask = await findTaskById(task.id, database);
      if (!currentTask) return;
      if (!existingLink) {
        if (
          await findExternalLink(
            integration.id,
            "pull_request",
            mergeRequest.iid.toString(),
            database,
          )
        )
          return;
        const resolved = await resolveMergeRequestTask({
          projectId: integration.projectId,
          projectSlug: integration.project!.slug,
          config,
          mergeRequest: { ...mergeRequest, source_branch: branchName },
          database,
        });
        if (resolved?.id !== task.id) return;
      }
      const metadata = {
        state: mergeRequest.state,
        draft: mergeRequest.draft === true,
        merged: false,
        branch: branchName,
        author: payload.user?.username ?? payload.user?.name,
      };

      if (existingLink) {
        await updateExternalLink(
          existingLink.id,
          {
            title: mergeRequest.title,
            url: mergeRequest.url,
            metadata,
          },
          database,
        );
      } else {
        await createExternalLink(
          {
            taskId: task.id,
            integrationId: integration.id,
            resourceType: "pull_request",
            externalId: mergeRequest.iid.toString(),
            url: mergeRequest.url,
            title: mergeRequest.title,
            metadata,
          },
          database,
        );
      }

      afterCommit(() =>
        publishEvent("task.updated", {
          projectId: integration.projectId,
          taskId: task.id,
        }),
      );

      if (!moveTask) {
        return;
      }

      // On reopen the link already exists, but the task still has to move.
      const targetStatus = await resolveWorkflowColumnSlug(
        integration.projectId,
        "gitlab",
        "pr_opened",
        null,
        database,
      );

      const wasDraft =
        parseLinkMetadata<{ draft: boolean }>(lockedLink?.metadata, {
          externalLinkId: existingLink?.id ?? "",
          source: "gitlab-merge-request-opened",
        }).draft === true;
      const canMove =
        !existingLink ||
        wasDraft ||
        !(await isTaskInFinalState(currentTask, database));

      if (targetStatus && currentTask.status !== targetStatus && canMove) {
        const statusResult = await updateTaskStatus(
          task.id,
          targetStatus,
          database,
          gitlabActor(payload.user),
        );
        queueStatusChange(
          afterCommit,
          statusResult,
          integration.project?.workspaceId,
        );
      }
    };
    if (existingLink)
      await withIntegrationLink(existingLink, integration, apply, integration);
    else await withIntegrationTask(task.id, integration, apply, integration);

    return;
  }
}
