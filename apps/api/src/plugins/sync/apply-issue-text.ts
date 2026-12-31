import { taskTable } from "../../database/schema";
import { publishEvent } from "../../events";
import { scheduleOrphanedAssetCleanup } from "../../storage/cleanup-assets";
import { formatTaskDescriptionFromIssue } from "../github/utils/format";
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

type TextField = "title" | "description";

export type IssueTextEdit = {
  action: string;
  issue: {
    number: number;
    title: string;
    body: string | null;
    updated_at?: string;
    html_url: string;
  };
  changes?: { title?: { from: string }; body?: { from: string } };
};

export async function applyIssueText(
  integration: WebhookIntegration,
  provider: "github" | "gitea",
  issue: IssueTextEdit["issue"],
  changes: NonNullable<IssueTextEdit["changes"]>,
) {
  const fields: TextField[] = [];
  if (changes.title) fields.push("title");
  if (changes.body) fields.push("description");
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
          if (!task) return;
          const metadata = parseLinkMetadata<{
            lastSync?: Partial<Record<TextField, SyncStamp>>;
          }>(locked.metadata, {
            externalLinkId: locked.id,
            source:
              provider === "github" ? "issue_edited" : "gitea_issue_edited",
          });

          const lastSync = { ...metadata.lastSync };
          const updates: Partial<Record<TextField, string>> = {};
          for (const field of fields) {
            const value =
              field === "title"
                ? issue.title
                : formatTaskDescriptionFromIssue(issue.body, task.id);
            const stamp = lastSync[field];
            if (stamp) {
              const confirmed =
                current &&
                (field === "title"
                  ? current.title
                  : formatTaskDescriptionFromIssue(
                      current.body ?? null,
                      task.id,
                    ));
              if (
                inboundEcho(stamp, value, issue.updated_at, confirmed, {
                  linkId: locked.id,
                  field,
                  localValue: task[field] ?? "",
                  confirmation,
                })
              )
                continue;
            }
            updates[field] = value;
            lastSync[field] = inboundStamp(
              stamp,
              value,
              provider,
              issue.updated_at,
            );
          }

          if (updates.title === undefined && updates.description === undefined)
            return;
          if (updates.description !== undefined) {
            await scheduleOrphanedAssetCleanup(
              db,
              task.id,
              task.description,
              updates.description,
            );
          }
          await db
            .update(taskTable)
            .set(updates)
            .where(linkedTaskScope(task.id, integration.projectId));
          await updateExternalLink(
            locked.id,
            {
              title: updates.title,
              metadata: { ...metadata, lastSync },
            },
            db,
          );
          afterCommit(() =>
            publishEvent("task.updated", {
              projectId: integration.projectId,
              taskId: locked.taskId,
              ...(updates.title !== undefined ? { titleChanged: true } : {}),
            }),
          );
        },
        {
          validate: (binding) =>
            issueEditScope(binding) === issueEditScope(integration),
        },
      ),
    () => deferIssueEdit(link, integration, fields),
  );
}
