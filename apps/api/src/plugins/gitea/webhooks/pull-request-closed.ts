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
import {
  findAllIntegrationsByGiteaRepo,
  repoOwnerLogin,
} from "../services/integration-lookup";
import { resolveTargetStatus } from "../utils/resolve-column";
import { type GiteaWebhookSender, giteaActor } from "../utils/webhook-actor";
import { baseUrlFromRepositoryHtmlUrl } from "../utils/webhook-repo";

type PRClosedPayload = {
  action: string;
  pull_request: {
    number: number;
    title: string;
    html_url: string;
    state: string;
    merged: boolean;
    merged_at: string | null;
    head: {
      ref: string;
    };
  };
  sender?: GiteaWebhookSender;
  repository: {
    owner: { login?: string; username?: string };
    name: string;
    html_url: string;
  };
};

export async function handleGiteaPullRequestClosed(
  payload: PRClosedPayload,
  integrationId?: string,
) {
  const { pull_request, repository } = payload;

  const baseUrl = baseUrlFromRepositoryHtmlUrl(repository.html_url);
  if (!baseUrl) return;

  const owner = repoOwnerLogin(repository);
  const integrations = await findAllIntegrationsByGiteaRepo(
    baseUrl,
    owner,
    repository.name,
    integrationId,
  );

  for (const integration of integrations) {
    const externalLink = await db.query.externalLinkTable.findFirst({
      where: and(
        eq(externalLinkTable.integrationId, integration.id),
        eq(externalLinkTable.resourceType, "pull_request"),
        eq(externalLinkTable.externalId, pull_request.number.toString()),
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

        const existingMetadata = lockedLink.metadata
          ? JSON.parse(lockedLink.metadata)
          : {};

        await updateExternalLink(
          externalLink.id,
          {
            metadata: {
              ...existingMetadata,
              state: "closed",
              merged: pull_request.merged,
              mergedAt: pull_request.merged_at,
            },
          },
          database,
        );

        if (pull_request.merged)
          afterCommit(() =>
            publishEvent("integration.pr_merged", {
              taskId: task.id,
              projectId: integration.projectId,
              eventId: `${integration.id}:pr_merged:${pull_request.number}`,
              pullRequest: {
                number: pull_request.number,
                title: pull_request.title,
                url: pull_request.html_url,
              },
            }),
          );

        afterCommit(() =>
          publishEvent("task.updated", {
            projectId: integration.projectId,
            taskId: task.id,
          }),
        );

        if (pull_request.merged) {
          const allTaskPRs = await database.query.externalLinkTable.findMany({
            where: and(
              eq(externalLinkTable.taskId, task.id),
              eq(externalLinkTable.resourceType, "pull_request"),
            ),
          });

          const hasOpenPRs = allTaskPRs.some((pr) => {
            if (pr.id === externalLink.id) return false;
            const metadata = pr.metadata ? JSON.parse(pr.metadata) : {};
            return metadata.state === "open";
          });

          if (!hasOpenPRs) {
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
                giteaActor(payload.sender),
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
          }
        }
      },
    );

    return;
  }
}
