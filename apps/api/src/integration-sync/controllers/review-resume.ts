import { createHash } from "node:crypto";
import { and, eq } from "drizzle-orm";
import { HTTPException } from "hono/http-exception";
import db from "../../database";
import { externalLinkTable, taskTable } from "../../database/schema";
import { parseLinkMetadata } from "../../plugins/github/utils/parse-link-metadata";
import { hasVerifiedGitHubBinding } from "../../plugins/github/config";
import { isTaskInFinalState } from "../../plugins/github/services/task-service";
import { taskMatchesRule } from "../../plugins/sync/eligibility";
import { isStateSyncPaused } from "../../plugins/sync/state-sync-paused";
import { providerIssue } from "../../plugins/sync/provider-issue";
import { isSyncPaused, readSyncRules } from "../../plugins/sync/rules";
import { getSyncIntegration } from "./get-integration";
import { getAuthorizedSyncProject } from "./authorized-project";
import type { IntegrationDatabase } from "../../plugins/github/services/integration-task-scope";
import type { ResumeProviderSnapshot } from "./resume-provider-snapshot";

export async function reviewSyncResume(
  projectId: string,
  provider: string,
  linkId: string,
  authorizedWorkspaceId: string,
  database: IntegrationDatabase = db,
  providerSnapshot?: ResumeProviderSnapshot,
) {
  const integration = await getSyncIntegration(projectId, provider, database);
  if (integration.project.workspaceId !== authorizedWorkspaceId)
    throw new HTTPException(403, {
      message: "Project no longer belongs to the authorized workspace",
    });
  const link = await database.query.externalLinkTable.findFirst({
    where: and(
      eq(externalLinkTable.id, linkId),
      eq(externalLinkTable.integrationId, integration.id),
      eq(externalLinkTable.resourceType, "issue"),
    ),
  });
  const task =
    link &&
    (await database.query.taskTable.findFirst({
      where: and(
        eq(taskTable.id, link.taskId),
        eq(taskTable.projectId, projectId),
      ),
    }));
  if (!link || !task)
    throw new HTTPException(404, { message: "Linked task not found" });
  if (
    !integration.isActive ||
    !isSyncPaused(link.metadata) ||
    !(await taskMatchesRule(
      task.id,
      projectId,
      readSyncRules(integration.config)!.outgoing,
      database,
    ))
  )
    throw new HTTPException(409, {
      message:
        "The task must match the current rule and be paused before resuming",
    });
  const metadata = parseLinkMetadata(link.metadata, {
    externalLinkId: link.id,
    source: "sync_resume",
  });
  if (metadata.syncRestored === true) {
    const config = JSON.parse(integration.config);
    if (
      integration.type !== "github" ||
      !hasVerifiedGitHubBinding(config) ||
      metadata.syncRestoreRepositoryId !== String(config.repositoryId)
    )
      throw new HTTPException(409, {
        message: "Reconnect the original repository before resuming sync",
      });
  }
  let snapshot = providerSnapshot;
  if (!snapshot) {
    try {
      const access = await providerIssue(
        integration,
        link,
        metadata.syncRestored === true,
      );
      snapshot = { access, remoteIssue: await access.read() };
    } catch {
      console.error("Sync resume provider read failed", {
        projectId,
        provider,
        linkId,
      });
      throw new HTTPException(502, {
        message: "External issue could not be read; sync remains paused",
      });
    }
  }
  // Provider latency must not allow a moved project's comparison to escape.
  await getAuthorizedSyncProject(projectId, authorizedWorkspaceId, database);
  const { remoteIssue } = snapshot;
  const remote = {
    title: remoteIssue.title,
    description: remoteIssue.description,
    state: remoteIssue.state,
  };
  const local = {
    title: task.title,
    description: task.description ?? "",
    state: isStateSyncPaused(task.status)
      ? remote.state
      : (await isTaskInFinalState(task, database))
        ? ("closed" as const)
        : ("open" as const),
  };
  const token = createHash("sha256")
    .update(
      JSON.stringify({
        binding: [integration.id, integration.config],
        task,
        link,
        local,
        remoteIssue,
      }),
    )
    .digest("hex");
  return {
    integration,
    link,
    task,
    snapshot,
    local,
    remote,
    remoteIssueLabels: remoteIssue.labels,
    remoteIssueUpdatedAt: remoteIssue.updatedAt,
    token,
  };
}
