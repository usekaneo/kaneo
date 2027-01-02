import type { activityTable } from "../../database/schema";
import { publishEvent } from "../../events";
import createNotification from "../../notification/controllers/create-notification";
import { parseMentionIds } from "../../utils/parse-mentions";

/** Events and notifications for a comment that has committed. */
export async function announceComment({
  task,
  activity,
  user,
  userId,
  content,
}: {
  task: {
    assignees: { id: string }[];
    projectId: string;
    title: string;
    workspaceId: string;
  };
  activity: typeof activityTable.$inferSelect;
  user: { name: string } | undefined;
  userId: string;
  content: string;
}) {
  const { taskId } = activity;
  try {
    await publishEvent("comment.created", {
      ...activity,
      comment: `**${user?.name}** commented:\n> ${content}`,
      projectId: task.projectId,
      workspaceId: task.workspaceId,
    });
  } catch {
    console.error("Failed to publish comment.created event");
  }

  // Notify any workspace members @mentioned in the comment (not the author).
  const mentionedIds = (parseMentionIds(content) ?? []).filter(
    (id) => id !== userId,
  );
  for (const mentionedId of mentionedIds) {
    try {
      await createNotification({
        userId: mentionedId,
        type: "task_mention",
        eventData: {
          taskTitle: task.title,
          mentionerName: user?.name ?? null,
          projectId: task.projectId,
          workspaceId: task.workspaceId,
        },
        resourceId: taskId,
        resourceType: "task",
      });
    } catch {
      console.error("Failed to create mention notification");
    }
  }

  for (const { id: assigneeId } of task.assignees) {
    if (assigneeId === userId || mentionedIds.includes(assigneeId)) continue;
    try {
      await createNotification({
        userId: assigneeId,
        type: "task_comment",
        eventData: {
          taskTitle: task.title,
          commenterName: user?.name ?? null,
          commentPreview: content.slice(0, 160),
          projectId: task.projectId,
          workspaceId: task.workspaceId,
        },
        resourceId: taskId,
        resourceType: "task",
      });
    } catch {
      console.error("Failed to create assignee notification");
    }
  }
}
