import { queueStatusChange } from "../../sync/status-change";
import { withIntegrationLink } from "../../github/services/with-integration-link";
import { isStateSyncPaused } from "../../sync/state-sync-paused";
import { linkedTaskScope } from "../../github/services/integration-task-scope";
import {
  findExternalLink,
  updateExternalLink,
} from "../../github/services/link-manager";
import { parseLinkMetadata } from "../../github/utils/parse-link-metadata";
import { updateTaskStatus } from "../../github/services/task-service";
import { findAllIntegrationsByGitlabProject } from "../services/integration-lookup";
import { isOutboundStateEcho } from "../../sync/is-outbound-state-echo";
import type { GitlabWebhookProject, GitlabWebhookUser } from "../utils/payload";
import { resolveWorkflowColumnSlug } from "../../sync/resolve-workflow-column";
import { gitlabActor } from "../utils/webhook-actor";

type IssueStateChangedPayload = {
  object_attributes: {
    iid: number;
    title: string;
    url: string;
    state?: string;
    action?: string;
    updated_at?: string;
  };
  user?: GitlabWebhookUser | null;
  project: GitlabWebhookProject;
};

export async function handleGitlabIssueStateChanged(
  payload: IssueStateChangedPayload,
  integrationId?: string,
) {
  const issue = payload.object_attributes;
  const { project } = payload;

  if (issue.action !== "close" && issue.action !== "reopen") {
    return;
  }

  const state = issue.action === "close" ? "closed" : "opened";
  const event = issue.action === "close" ? "issue_closed" : "issue_reopened";
  const integrations = await findAllIntegrationsByGitlabProject(
    project,
    integrationId,
  );

  for (const integration of integrations) {
    const externalLink = await findExternalLink(
      integration.id,
      "issue",
      issue.iid.toString(),
    );
    if (!externalLink) {
      continue;
    }

    await withIntegrationLink(
      externalLink,
      integration,
      async (db, afterCommit, externalLink) => {
        const task = await db.query.taskTable.findFirst({
          where: linkedTaskScope(externalLink.taskId, integration.projectId),
        });

        if (!task) {
          return;
        }

        if (isStateSyncPaused(task.status)) return;

        const existingMetadata = parseLinkMetadata(externalLink.metadata, {
          externalLinkId: externalLink.id,
          source: `gitlab_${event}`,
        });
        if (isOutboundStateEcho(existingMetadata, state, issue.updated_at))
          return;

        const targetStatus = await resolveWorkflowColumnSlug(
          task.projectId,
          "gitlab",
          event,
          null,
          db,
        );

        if (targetStatus) {
          const statusResult = await updateTaskStatus(
            task.id,
            targetStatus,
            db,
            gitlabActor(payload.user),
          );
          queueStatusChange(
            afterCommit,
            statusResult,
            integration.project?.workspaceId,
            integration.id,
          );
        }

        await updateExternalLink(
          externalLink.id,
          {
            metadata: {
              ...existingMetadata,
              state,
            },
          },
          db,
        );
      },
    );
  }
}
