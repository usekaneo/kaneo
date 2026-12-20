import { withIntegrationLink } from "../services/with-integration-link";
import { and, eq } from "drizzle-orm";
import db from "../../../database";
import { externalLinkTable } from "../../../database/schema";
import { publishEvent } from "../../../events";
import { updateExternalLink } from "../services/link-manager";
import {
  findAllIntegrationsByRepo,
  findTaskById,
  updateTaskStatus,
} from "../services/task-service";
import { parseLinkMetadata } from "../utils/parse-link-metadata";
import { resolveTargetStatus } from "../utils/resolve-column";
import { type GitHubWebhookSender, githubActor } from "../utils/webhook-actor";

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
  sender?: GitHubWebhookSender;
  installation?: { id: number };
  repository: {
    id: number;
    owner: { login: string };
    name: string;
  };
};

export async function handlePullRequestClosed(payload: PRClosedPayload) {
  const { pull_request } = payload;

  const integrations = await findAllIntegrationsByRepo(payload);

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

        const existingMetadata = parseLinkMetadata(lockedLink.metadata, {
          externalLinkId: externalLink.id,
          source: "pull_request_closed",
        });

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
            const metadata = parseLinkMetadata(pr.metadata, {
              externalLinkId: pr.id,
              source: "pull_request_closed",
            });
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
                githubActor(payload.sender),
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
