import { withIntegrationLink } from "../../github/services/with-integration-link";
import { and, eq } from "drizzle-orm";
import db from "../../../database";
import { externalLinkTable } from "../../../database/schema";
import { publishEvent } from "../../../events";
import { updateExternalLink } from "../../github/services/link-manager";
import {
  findTaskById,
  updateTaskStatus,
} from "../../github/services/task-service";
import { findAllIntegrationsByGitlabProject } from "../services/integration-lookup";
import type { GitlabWebhookProject, GitlabWebhookUser } from "../utils/payload";
import { resolveTargetStatus } from "../utils/resolve-column";
import { gitlabActor } from "../utils/webhook-actor";
import { baseUrlFromProjectWebUrl } from "../utils/webhook-project";

type MergeRequestClosedPayload = {
  object_attributes: {
    iid: number;
    title: string;
    url: string;
    state: string;
    action?: string;
    source_branch?: string;
  };
  user?: GitlabWebhookUser | null;
  project: GitlabWebhookProject;
};

export async function handleGitlabMergeRequestClosed(
  payload: MergeRequestClosedPayload,
  integrationId?: string,
) {
  const mergeRequest = payload.object_attributes;
  const { project } = payload;
  const merged = mergeRequest.action === "merge";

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
    try {
      JSON.parse(integration.config);
    } catch (error) {
      console.error("Invalid GitLab config for integration", {
        integrationId: integration.id,
        error,
      });
      continue;
    }

    const externalLink = await db.query.externalLinkTable.findFirst({
      where: and(
        eq(externalLinkTable.integrationId, integration.id),
        eq(externalLinkTable.resourceType, "pull_request"),
        eq(externalLinkTable.externalId, mergeRequest.iid.toString()),
      ),
    });

    if (!externalLink) {
      continue;
    }

    await withIntegrationLink(
      externalLink,
      integration,
      async (database, afterCommit, lockedLink) => {
        const task = await findTaskById(externalLink.taskId, database);

        if (!task) {
          return;
        }

        let existingMetadata: Record<string, unknown> = {};
        if (lockedLink.metadata) {
          try {
            existingMetadata = JSON.parse(lockedLink.metadata) as Record<
              string,
              unknown
            >;
          } catch (error) {
            console.warn("Failed to parse GitLab merge request metadata", {
              externalLinkId: externalLink.id,
              metadata: lockedLink.metadata,
              error,
            });
          }
        }

        await updateExternalLink(
          externalLink.id,
          {
            metadata: {
              ...existingMetadata,
              state: merged ? "merged" : "closed",
              draft: false,
              merged,
            },
          },
          database,
        );

        if (merged)
          afterCommit(() =>
            publishEvent("integration.pr_merged", {
              taskId: task.id,
              projectId: integration.projectId,
              eventId: `${integration.id}:pr_merged:${mergeRequest.iid}`,
              pullRequest: {
                number: mergeRequest.iid,
                title: mergeRequest.title,
                url: mergeRequest.url,
              },
            }),
          );

        afterCommit(() =>
          publishEvent("task.updated", {
            projectId: integration.projectId,
            taskId: task.id,
          }),
        );

        if (!merged) {
          return;
        }

        const allTaskMergeRequests =
          await database.query.externalLinkTable.findMany({
            where: and(
              eq(externalLinkTable.taskId, task.id),
              eq(externalLinkTable.resourceType, "pull_request"),
            ),
          });

        const hasOpenMergeRequests = allTaskMergeRequests.some((link) => {
          if (link.id === externalLink.id) return false;
          try {
            const metadata = link.metadata
              ? (JSON.parse(link.metadata) as { state?: string })
              : {};
            return metadata.state === "opened";
          } catch {
            return false;
          }
        });

        if (hasOpenMergeRequests) {
          return;
        }

        const targetStatus = await resolveTargetStatus(
          integration.projectId,
          "pr_merged",
          null,
          database,
        );

        if (targetStatus) {
          const statusResult = await updateTaskStatus(
            task.id,
            targetStatus,
            database,
            gitlabActor(payload.user),
          );
          if (
            statusResult.applied &&
            statusResult.before.status !== statusResult.after.status
          ) {
            afterCommit(() =>
              publishEvent("task.status_changed", {
                workspaceId: integration.project?.workspaceId,
                taskId: statusResult.after.id,
                projectId: statusResult.after.projectId,
                userId: null,
                oldStatus: statusResult.before.status,
                newStatus: statusResult.after.status,
                title: statusResult.after.title,
                assigneeId: statusResult.after.userId,
                type: "status_changed",
              }),
            );
          }
        }
      },
    );

    return;
  }
}
