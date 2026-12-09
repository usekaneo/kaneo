import { publishEvent } from "../events";

type TaskMilestone = {
  id: string;
  projectId: string;
  title: string;
  milestoneId: string | null;
};

export async function publishTaskMilestoneChanged(
  before: Pick<TaskMilestone, "milestoneId">,
  after: TaskMilestone,
  options: {
    workspaceId?: string;
    userId: string | null;
    sourceIntegrationId?: string;
  },
) {
  if (before.milestoneId === after.milestoneId) return;
  await publishEvent("task.milestone_changed", {
    taskId: after.id,
    projectId: after.projectId,
    workspaceId: options.workspaceId,
    userId: options.userId,
    title: after.title,
    oldMilestoneId: before.milestoneId,
    newMilestoneId: after.milestoneId,
    type: "milestone_changed",
    ...(options.sourceIntegrationId
      ? { sourceIntegrationId: options.sourceIntegrationId }
      : {}),
  });
}
