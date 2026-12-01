import { and, eq } from "drizzle-orm";
import { milestoneTable, taskTable } from "../../../database/schema";
import {
  type Milestone,
  publishMilestoneChanged,
} from "../../../milestone/milestone-events";
import { publishTaskMilestoneChanged } from "../../../task/publish-task-milestone-changed";
import {
  findLinkedMilestone,
  linkMilestone,
} from "../../../milestone/external-links";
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

/**
 * The project milestone that stands for a GitLab milestone: the linked one
 * (renamed when GitLab renamed it, since GitLab sends no event for that), else
 * the one with its title, else a new one. The result is linked to it.
 */
export async function findOrCreateMilestone(
  db: IntegrationDatabase,
  projectId: string,
  gitlab: GitlabMilestone,
  integrationId: string,
): Promise<{ milestone: Milestone; created: boolean; previousTitle?: string }> {
  const gitlabId = String(gitlab.id);
  const titleTaken = async (title: string) =>
    (
      await db
        .select({ id: milestoneTable.id })
        .from(milestoneTable)
        .where(
          and(
            eq(milestoneTable.projectId, projectId),
            eq(milestoneTable.title, title),
          ),
        )
    ).length > 0;

  const linked = await findLinkedMilestone(db, integrationId, gitlabId);
  if (linked?.projectId === projectId) {
    if (linked.title === gitlab.title || (await titleTaken(gitlab.title)))
      return { milestone: linked, created: false };
    const [renamed] = await db
      .update(milestoneTable)
      .set({ title: gitlab.title })
      .where(eq(milestoneTable.id, linked.id))
      .returning();
    return {
      milestone: renamed ?? linked,
      created: false,
      previousTitle: linked.title,
    };
  }

  const byTitle = and(
    eq(milestoneTable.projectId, projectId),
    eq(milestoneTable.title, gitlab.title),
  );
  const [existing] = await db.select().from(milestoneTable).where(byTitle);
  if (existing) {
    await linkMilestone(db, existing.id, integrationId, gitlabId);
    return { milestone: existing, created: false };
  }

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
  const milestone =
    inserted ?? (await db.select().from(milestoneTable).where(byTitle))[0];
  if (!milestone) throw new Error("Failed to create milestone from GitLab");
  await linkMilestone(db, milestone.id, integrationId, gitlabId);
  return { milestone, created: Boolean(inserted) };
}

/** Publishes a milestone that syncing an issue created or renamed. */
export function publishResolvedMilestone(
  result: Awaited<ReturnType<typeof findOrCreateMilestone>>,
  integrationId: string,
) {
  if (!result.created && !result.previousTitle) return Promise.resolve();
  return publishMilestoneChanged({
    projectId: result.milestone.projectId,
    action: result.created ? "created" : "updated",
    milestone: result.milestone,
    ...(result.previousTitle ? { previousTitle: result.previousTitle } : {}),
    sourceIntegrationId: integrationId,
  });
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
    const result = await findOrCreateMilestone(
      db,
      task.projectId,
      gitlab,
      integration.id,
    );
    milestoneId = result.milestone.id;
    afterCommit(() => publishResolvedMilestone(result, integration.id));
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
