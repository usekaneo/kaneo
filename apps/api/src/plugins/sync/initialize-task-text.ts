import db from "../../database";
import { and, eq } from "drizzle-orm";
import { externalLinkTable } from "../../database/schema";
import { linkedTaskScope } from "../github/services/integration-task-scope";
import { updateExternalLink } from "../github/services/link-manager";
import { syncLatestTaskValue } from "../github/services/sync-latest-task-value";
import { UnavailableGithubIssue } from "../github/services/sync-restored-issue";
import { withIntegrationLink } from "../github/services/with-integration-link";
import { parseLinkMetadata } from "../github/utils/parse-link-metadata";
import type { PluginContext, TaskCreatedEvent } from "../types";
import { canSyncTask } from "./eligibility";
import { providerIssue, UnsafeProviderIssue } from "./provider-issue";

export async function initializeTaskText(
  event: TaskCreatedEvent,
  context: PluginContext,
  link: { id: string; metadata?: string | null },
  send: (
    field: "title" | "description",
    value: string,
  ) => Promise<string | undefined>,
) {
  const task = await db.query.taskTable.findFirst({
    where: linkedTaskScope(event.taskId, context.projectId),
  });
  if (!task) throw new Error("Task sync scope changed");
  const stored = await db.query.externalLinkTable.findFirst({
    where: and(
      eq(externalLinkTable.id, link.id),
      eq(externalLinkTable.taskId, event.taskId),
      eq(externalLinkTable.integrationId, context.integrationId),
    ),
    columns: { metadata: true, externalId: true },
  });
  if (!stored) throw new Error("Issue sync scope changed");
  const progress = parseLinkMetadata<{
    syncInitializedText?: { title: string | null; description: string | null };
    syncCreatedText?: { title: string | null; description: string | null };
  }>(stored.metadata, {
    externalLinkId: link.id,
    source: "sync_initialization",
  });
  const previous = progress.syncInitializedText ?? progress.syncCreatedText;
  const values = { title: task.title, description: task.description ?? "" };
  const retry = context.expectedIssueReceipt?.initialization;
  let remote;
  if (retry) {
    const binding = {
      type: retry.type,
      config: JSON.stringify(context.config),
    };
    const issue = await providerIssue(
      binding,
      { taskId: task.id, externalId: stored.externalId },
      true,
    );
    try {
      remote = await issue.read();
    } catch (error) {
      // Only a verified mismatch warrants pausing. A 404 may mean lost access.
      if (
        error instanceof UnavailableGithubIssue ||
        error instanceof UnsafeProviderIssue
      )
        await withIntegrationLink(
          { id: link.id, taskId: task.id },
          { id: context.integrationId, projectId: context.projectId },
          async (tx, _afterCommit, locked) => {
            if (
              locked.externalId !== stored.externalId ||
              locked.metadata !== stored.metadata
            )
              return;
            await updateExternalLink(
              link.id,
              { metadata: { syncFilterPaused: true } },
              tx,
            );
          },
          binding,
        );
      throw error;
    }
  }
  for (const field of ["title", "description"] as const) {
    const baseline = previous?.[field];
    if (baseline === null || baseline === values[field]) continue;
    // Whitespace-only descriptions are sent as a footer with no body.
    const sentValue =
      field === "description" && baseline?.trim() === "" ? "" : baseline;
    if (remote && remote[field] !== sentValue) continue;
    const sent = await syncLatestTaskValue(
      task.id,
      context.projectId,
      { id: link.id, integrationId: context.integrationId },
      field,
      values[field],
      (value) => send(field, value),
      undefined,
      { config: JSON.stringify(context.config) },
    );
    if (!sent) throw new Error("Issue text needs retry");
    // A later description failure must not replay an accepted title over a
    // provider edit. Keep any unproven description explicitly skipped.
    if (
      field === "title" &&
      previous?.description !== null &&
      previous?.description !== values.description
    )
      await updateExternalLink(link.id, {
        metadata: { syncInitializedText: { ...previous, title: values.title } },
      });
  }
  if (
    !(await canSyncTask(
      event.taskId,
      context.integrationId,
      undefined,
      JSON.stringify(context.config),
    ))
  )
    throw new Error("Issue sync scope changed");
  await updateExternalLink(link.id, {
    metadata: { syncInitializedText: values },
  });
  const current = await db.query.taskTable.findFirst({
    where: linkedTaskScope(event.taskId, context.projectId),
  });
  if (!current || current.number === null)
    throw new Error("Task sync scope changed");
  return {
    ...event,
    title: current.title,
    description: current.description,
    priority: current.priority,
    status: current.status,
    userId: current.userId ?? "",
    number: current.number,
  };
}
