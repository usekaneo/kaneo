import type { ExternalActor } from "../../activity/external-actor";
import {
  isTaskInFinalState,
  updateTaskStatus,
} from "../github/services/task-service";
import { deferIssueEdit } from "../github/services/defer-issue-edit";
import { linkedTaskScope } from "../github/services/integration-task-scope";
import {
  findExternalLink,
  updateExternalLink,
} from "../github/services/link-manager";
import { withIntegrationLink } from "../github/services/with-integration-link";
import { issueEditScope } from "../github/utils/deferred-issue-edit";
import {
  inboundEcho,
  withEchoConfirmation,
} from "../github/utils/inbound-echo";
import { parseLinkMetadata } from "../github/utils/parse-link-metadata";
import { inboundStamp, type SyncStamp } from "../github/utils/sync-echo";
import type { WebhookIntegration } from "./webhook-integration";
import { readCurrentIssue } from "./read-current-issue";
import { isOutboundStateEcho } from "./is-outbound-state-echo";
import { resolveWorkflowColumnSlug } from "./resolve-workflow-column";
import { isStateSyncPaused } from "./state-sync-paused";
import { queueStatusChange } from "./status-change";

export async function applyIssueState(
  integration: WebhookIntegration,
  provider: "github" | "gitea",
  action: "closed" | "reopened",
  issue: { number: number; state?: string; updated_at?: string },
  actor?: ExternalActor,
) {
  const state = action === "closed" ? "closed" : "open";
  const event = `issue_${action}`;
  const link = await findExternalLink(
    integration.id,
    "issue",
    issue.number.toString(),
  );
  if (!link) return;

  await withEchoConfirmation(
    () => readCurrentIssue(provider, integration.config, issue.number),
    (current, confirmation) =>
      withIntegrationLink(
        link,
        integration,
        async (db, afterCommit, locked) => {
          const task = await db.query.taskTable.findFirst({
            where: linkedTaskScope(locked.taskId, integration.projectId),
          });
          if (!task || isStateSyncPaused(task.status)) return;

          const metadata = parseLinkMetadata<
            Record<string, unknown> & { lastSync?: { state?: SyncStamp } }
          >(locked.metadata, {
            externalLinkId: locked.id,
            source: provider === "github" ? event : `gitea_${event}`,
          });
          if (
            provider === "github" &&
            (metadata.createdFrom === "kaneo" ||
              (state === "open" && metadata.state === "open"))
          )
            return;

          const stamp = metadata.lastSync?.state;
          const confirmedState =
            current && provider === "gitea"
              ? (current.state ?? issue.state)
              : current?.state;
          if (
            inboundEcho(stamp, state, issue.updated_at, confirmedState, {
              linkId: locked.id,
              field: "state",
              localValue: (await isTaskInFinalState(task, db))
                ? "closed"
                : "open",
              confirmation,
            })
          )
            return;
          if (
            provider === "gitea" &&
            isOutboundStateEcho(metadata, state, issue.updated_at)
          )
            return;

          const target = await resolveWorkflowColumnSlug(
            task.projectId,
            provider,
            event,
            null,
            db,
          );
          if (target) {
            const result = await updateTaskStatus(task.id, target, db, actor);
            queueStatusChange(
              afterCommit,
              result,
              integration.project?.workspaceId,
            );
          }

          await updateExternalLink(
            locked.id,
            {
              metadata: {
                ...metadata,
                state,
                lastSync: {
                  ...metadata.lastSync,
                  state: inboundStamp(
                    stamp,
                    state,
                    provider,
                    current?.updated_at ?? issue.updated_at,
                  ),
                },
              },
            },
            db,
          );
        },
        {
          validate: (binding) =>
            issueEditScope(binding) === issueEditScope(integration),
        },
      ),
    () => deferIssueEdit(link, integration, ["state"]),
  );
}
