import { eq } from "drizzle-orm";
import db from "../../../database";
import { milestoneTable } from "../../../database/schema";
import { createIssueWrite } from "../../sync/dispatch-issue-write";
import { canSyncTask } from "../../sync/eligibility";
import { findExternalLinksByTask } from "../../github/services/link-manager";
import type { PluginContext, TaskMilestoneChangedEvent } from "../../types";
import type { GitlabConfig } from "../config";
import { createGitlabClient } from "../utils/gitlab-api";
import { resolveGitlabMilestone } from "../utils/milestones";

/** Sets the linked issue's milestone to the GitLab milestone with the same title. */
export async function handleTaskMilestoneChanged(
  event: TaskMilestoneChangedEvent,
  context: PluginContext,
): Promise<void> {
  if (
    !(await canSyncTask(
      event.taskId,
      context.integrationId,
      undefined,
      JSON.stringify(context.config),
    ))
  )
    return;

  const config = context.config as GitlabConfig;
  if (!config.baseUrl || !config.accessToken) return;

  try {
    const links = await findExternalLinksByTask(event.taskId);
    const issueLink = links.find(
      (link) =>
        link.integrationId === context.integrationId &&
        link.resourceType === "issue",
    );
    if (!issueLink) return;

    const issueIid = Number.parseInt(issueLink.externalId, 10);
    if (Number.isNaN(issueIid)) return;

    const milestone = event.newMilestoneId
      ? await db.query.milestoneTable.findFirst({
          where: eq(milestoneTable.id, event.newMilestoneId),
        })
      : null;
    // The milestone was deleted after the change; its deletion syncs on its own.
    if (event.newMilestoneId && !milestone) return;

    const client = createGitlabClient(config);
    const write = createIssueWrite(
      { ...issueLink, taskId: event.taskId },
      JSON.stringify(context.config),
    );
    await write(async () => {
      const gitlabMilestone = milestone
        ? await resolveGitlabMilestone(
            client,
            config.projectPath,
            context.integrationId,
            milestone,
          )
        : null;
      // GitLab removes the milestone when milestone_id is 0.
      return client.updateIssue(config.projectPath, issueIid, {
        milestone_id: gitlabMilestone?.id ?? 0,
      });
    });
  } catch (error) {
    console.error("Failed to update GitLab issue milestone:", error);
  }
}
