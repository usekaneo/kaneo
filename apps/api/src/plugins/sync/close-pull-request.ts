import { and, eq, ne } from "drizzle-orm";
import type { ExternalActor } from "../../activity/external-actor";
import { externalLinkTable } from "../../database/schema";
import { publishEvent } from "../../events";
import { externalLinkScope } from "../github/services/integration-task-scope";
import {
  findExternalLink,
  updateExternalLink,
} from "../github/services/link-manager";
import { updateTaskStatus } from "../github/services/task-service";
import { withIntegrationLink } from "../github/services/with-integration-link";
import { parseLinkMetadata } from "../github/utils/parse-link-metadata";
import {
  resolveWorkflowColumnSlug,
  type WorkflowIntegrationType,
} from "./resolve-workflow-column";
import { queueStatusChange } from "./status-change";
import type { WebhookIntegration } from "./webhook-integration";

export type PullRequestClosed = {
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
};

type ClosedPullRequest = {
  provider: WorkflowIntegrationType;
  number: number;
  merged: boolean;
  mergedAt?: string | null;
  actor?: ExternalActor;
};

export async function closePullRequest(
  integrations: WebhookIntegration[],
  { provider, number, merged, mergedAt, actor }: ClosedPullRequest,
) {
  for (const integration of integrations) {
    const link = await findExternalLink(
      integration.id,
      "pull_request",
      String(number),
    );
    if (!link) continue;

    await withIntegrationLink(
      link,
      integration,
      async (db, afterCommit, locked) => {
        const { taskId } = locked;
        await updateExternalLink(
          locked.id,
          {
            metadata:
              provider === "gitlab"
                ? { state: merged ? "merged" : "closed", draft: false, merged }
                : { state: "closed", merged, mergedAt },
          },
          db,
        );
        afterCommit(() =>
          publishEvent("task.updated", {
            projectId: integration.projectId,
            taskId,
          }),
        );
        if (!merged) return;

        const others = await db.query.externalLinkTable.findMany({
          columns: { id: true, metadata: true },
          where: and(
            eq(externalLinkTable.taskId, taskId),
            eq(externalLinkTable.resourceType, "pull_request"),
            ne(externalLinkTable.id, locked.id),
            externalLinkScope(),
          ),
        });
        // One task can have both GitLab merge requests and GitHub or Gitea PRs.
        const stillOpen = others.some((other) => {
          const { state } = parseLinkMetadata(other.metadata, {
            externalLinkId: other.id,
            source: "pull_request_closed",
          });
          return state === "open" || state === "opened";
        });
        if (stillOpen) return;

        const target = await resolveWorkflowColumnSlug(
          integration.projectId,
          provider,
          "pr_merged",
          null,
          db,
        );
        if (!target) return;
        const result = await updateTaskStatus(taskId, target, db, actor);
        queueStatusChange(afterCommit, result, integration.project.workspaceId);
      },
      integration,
    );
    return;
  }
}
