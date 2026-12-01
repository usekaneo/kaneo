import { and, eq } from "drizzle-orm";
import { milestoneTable, taskTable } from "../../../database/schema";
import {
  type Milestone,
  publishMilestoneChanged,
} from "../../../milestone/milestone-events";
import { publishTaskMilestoneChanged } from "../../../task/publish-task-milestone-changed";
import type { IntegrationDatabase } from "../../github/services/integration-task-scope";
import type { GitlabConfig } from "../config";
import { createGitlabClient, type GitlabMilestone } from "./gitlab-api";

/**
 * The GitLab milestone an issue points to: null when it has none, undefined
 * when it cannot be read (a group milestone, or GitLab failed). Call it before
 * a sync transaction so provider latency never holds row locks.
 */
export async function fetchIssueMilestone(
  config: GitlabConfig,
  milestoneId: number | null | undefined,
): Promise<GitlabMilestone | null | undefined> {
  if (!milestoneId) return null;
  try {
    return await createGitlabClient(config).getMilestone(
      config.projectPath,
      milestoneId,
    );
  } catch (error) {
    // Group milestones are not project milestones and are not synced.
    console.warn("Skipping GitLab issue milestone that cannot be read", {
      milestoneId,
      error,
    });
    return undefined;
  }
}

/** The project milestone with the GitLab milestone's title, created when missing. */
export async function findOrCreateMilestone(
  db: IntegrationDatabase,
  projectId: string,
  gitlab: GitlabMilestone,
): Promise<{ milestone: Milestone; created: boolean }> {
  const byTitle = and(
    eq(milestoneTable.projectId, projectId),
    eq(milestoneTable.title, gitlab.title),
  );
  const [existing] = await db.select().from(milestoneTable).where(byTitle);
  if (existing) return { milestone: existing, created: false };

  const [inserted] = await db
    .insert(milestoneTable)
    .values({
      projectId,
      title: gitlab.title,
      description: gitlab.description || null,
      dueDate: gitlab.due_date ? new Date(gitlab.due_date) : null,
      state: gitlab.state === "closed" ? "closed" : "active",
    })
    .onConflictDoNothing({
      target: [milestoneTable.projectId, milestoneTable.title],
    })
    .returning();
  if (inserted) return { milestone: inserted, created: true };

  const [concurrent] = await db.select().from(milestoneTable).where(byTitle);
  if (!concurrent) throw new Error("Failed to create milestone from GitLab");
  return { milestone: concurrent, created: false };
}

/** Puts a linked task in the milestone its GitLab issue now has. */
export async function applyIssueMilestone(
  db: IntegrationDatabase,
  afterCommit: (effect: () => Promise<void>) => void,
  task: {
    id: string;
    projectId: string;
    title: string;
    milestoneId: string | null;
  },
  gitlab: GitlabMilestone | null,
  integration: { id: string; project?: { workspaceId: string } | null },
) {
  let milestoneId: string | null = null;
  if (gitlab) {
    const { milestone, created } = await findOrCreateMilestone(
      db,
      task.projectId,
      gitlab,
    );
    milestoneId = milestone.id;
    if (created) {
      afterCommit(() =>
        publishMilestoneChanged({
          projectId: task.projectId,
          action: "created",
          milestone,
          sourceIntegrationId: integration.id,
        }),
      );
    }
  }

  // The echo of Kaneo's own outbound write lands here and changes nothing.
  if (task.milestoneId === milestoneId) return;

  await db
    .update(taskTable)
    .set({ milestoneId })
    .where(
      and(eq(taskTable.id, task.id), eq(taskTable.projectId, task.projectId)),
    );
  afterCommit(() =>
    publishTaskMilestoneChanged(
      task,
      { ...task, milestoneId },
      {
        workspaceId: integration.project?.workspaceId,
        userId: null,
        sourceIntegrationId: integration.id,
      },
    ),
  );
}
