import type { MilestoneChangedEvent, PluginContext } from "../../types";
import type { GitlabConfig } from "../config";
import { createGitlabClient } from "../utils/gitlab-api";
import {
  findGitlabMilestoneById,
  gitlabMilestoneChanges,
  resolveGitlabMilestone,
} from "../utils/milestones";

/** Mirrors a Kaneo milestone to its GitLab project milestone. */
export async function handleMilestoneChanged(
  event: MilestoneChangedEvent,
  context: PluginContext,
): Promise<void> {
  const config = context.config as GitlabConfig;
  if (!config.baseUrl || !config.accessToken || !config.projectPath) return;

  const client = createGitlabClient(config);
  const { milestone } = event;

  try {
    if (event.action === "deleted") {
      // The link was deleted with the milestone, so the event carries its id.
      const existing =
        (await findGitlabMilestoneById(
          client,
          config.projectPath,
          event.externalIds?.[context.integrationId],
        )) ??
        (await client.findMilestoneByTitle(
          config.projectPath,
          milestone.title,
        ));
      if (existing) {
        await client.deleteMilestone(config.projectPath, existing.id);
      }
      return;
    }

    const existing = await resolveGitlabMilestone(
      client,
      config.projectPath,
      context.integrationId,
      milestone,
      { previousTitle: event.previousTitle },
    );
    if (!existing) return;

    const changes = gitlabMilestoneChanges(existing, milestone);
    // An unchanged milestone is usually the echo of a GitLab webhook.
    if (Object.keys(changes).length === 0) return;
    await client.updateMilestone(config.projectPath, existing.id, changes);
  } catch (error) {
    console.error("Failed to sync milestone to GitLab:", {
      integrationId: context.integrationId,
      milestoneId: milestone.id,
      action: event.action,
      error,
    });
  }
}
