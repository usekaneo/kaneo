import { withIntegrationLink } from "../../github/services/with-integration-link";
import { isStateSyncPaused } from "../../sync/state-sync-paused";
import { linkedTaskScope } from "../../github/services/integration-task-scope";
import { and, eq } from "drizzle-orm";
import db from "../../../database";
import { externalLinkTable } from "../../../database/schema";
import { publishEvent } from "../../../events";
import { updateExternalLink } from "../../github/services/link-manager";
import { updateTaskStatus } from "../../github/services/task-service";
import { findAllIntegrationsByGitlabProject } from "../services/integration-lookup";
import {
  OUTBOUND_STATE_ECHO_WINDOW_MS,
  parseIssueUpdatedAtMs,
} from "../utils/outbound-echo";
import type { GitlabWebhookProject, GitlabWebhookUser } from "../utils/payload";
import { resolveTargetStatus } from "../utils/resolve-column";
import { gitlabActor } from "../utils/webhook-actor";
import { baseUrlFromProjectWebUrl } from "../utils/webhook-project";

type IssueClosedPayload = {
  object_attributes: {
    iid: number;
    title: string;
    url: string;
    state: string;
    action?: string;
    updated_at?: string;
  };
  user?: GitlabWebhookUser | null;
  project: GitlabWebhookProject;
};

export async function handleGitlabIssueClosed(
  payload: IssueClosedPayload,
  integrationId?: string,
) {
  const issue = payload.object_attributes;
  const { project } = payload;

  if (issue.action !== "close") {
    return;
  }

  const baseUrl = baseUrlFromProjectWebUrl(
    project.web_url,
    project.path_with_namespace,
  );
  if (!baseUrl) return;

  const integrations = await findAllIntegrationsByGitlabProject(
    baseUrl,
    project.path_with_namespace,
    integrationId,
  );

  for (const integration of integrations) {
    const externalLink = await db.query.externalLinkTable.findFirst({
      where: and(
        eq(externalLinkTable.integrationId, integration.id),
        eq(externalLinkTable.resourceType, "issue"),
        eq(externalLinkTable.externalId, issue.iid.toString()),
      ),
    });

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

        let existingMetadata: Record<string, unknown> = {};
        if (externalLink.metadata) {
          try {
            existingMetadata = JSON.parse(externalLink.metadata) as Record<
              string,
              unknown
            >;
          } catch (error) {
            console.warn(
              "Failed to parse GitLab issue metadata for close sync",
              {
                externalLinkId: externalLink.id,
                metadata: externalLink.metadata,
                error,
              },
            );
          }
        }

        // Only an echo if it reports the state Kaneo last wrote.
        const lastOutbound = existingMetadata.lastOutboundStateSyncAt;
        if (
          typeof lastOutbound === "number" &&
          Number.isFinite(lastOutbound) &&
          existingMetadata.state === "closed"
        ) {
          const eventMs = parseIssueUpdatedAtMs(issue);
          if (
            eventMs !== null &&
            Math.abs(eventMs - lastOutbound) <= OUTBOUND_STATE_ECHO_WINDOW_MS
          ) {
            return;
          }
        }

        const targetStatus = await resolveTargetStatus(
          task.projectId,
          "issue_closed",
          null,
          db,
        );

        if (targetStatus) {
          const statusResult = await updateTaskStatus(
            task.id,
            targetStatus,
            db,
          );
          if (
            statusResult.applied &&
            statusResult.before.status !== statusResult.after.status
          ) {
            afterCommit(() =>
              publishEvent("task.status_changed", {
                workspaceId: integration.project?.workspaceId,
                sourceIntegrationId: integration.id,
                taskId: statusResult.after.id,
                projectId: statusResult.after.projectId,
                userId: null,
                externalActor: gitlabActor(payload.user),
                oldStatus: statusResult.before.status,
                newStatus: statusResult.after.status,
                title: statusResult.after.title,
                assigneeId: statusResult.after.userId,
                type: "status_changed",
              }),
            );
          }
        }

        await updateExternalLink(
          externalLink.id,
          {
            metadata: {
              ...existingMetadata,
              state: "closed",
            },
          },
          db,
        );
      },
    );
  }
}
