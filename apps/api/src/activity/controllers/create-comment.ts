import { eq } from "drizzle-orm";
import { HTTPException } from "hono/http-exception";
import db from "../../database";
import {
  activityTable,
  projectTable,
  taskTable,
  userTable,
} from "../../database/schema";
import { publishEvent } from "../../events";
import createNotification, {
  dispatchNotification,
  persistNotification,
} from "../../notification/controllers/create-notification";
import { findInaccessibleProjectIds } from "../../project-access/find-inaccessible-project-ids";
import {
  assertAssetsAvailable,
  extractAssetIds,
} from "../../storage/cleanup-assets";
import { lockTaskUpdateAccess } from "../../task/controllers/lock-task-update-access";
import { parseMentionIds } from "../../utils/parse-mentions";

type Database = Parameters<Parameters<typeof db.transaction>[0]>[0];
type Activity = typeof activityTable.$inferSelect;
type CommentOptions = {
  external?: { userName: string; source: string };
  workspaceId?: string;
};
export type RecordedComment = {
  activity: Activity;
  projectId: string | null;
  workspaceId: string;
  summary: string;
  notifications: Array<{ id: string; userId: string }>;
};

async function writeComment(
  database: Database,
  taskId: string,
  userId: string,
  content: string,
  options?: CommentOptions,
) {
  const { external, workspaceId } = options ?? {};
  if (workspaceId) await lockTaskUpdateAccess(database, workspaceId, userId);
  // Match project and task moves so the write and event use the same scope.
  const [task] = await database
    .select({
      assigneeId: taskTable.userId,
      projectId: taskTable.projectId,
      title: taskTable.title,
      workspaceId: projectTable.workspaceId,
    })
    .from(projectTable)
    .innerJoin(taskTable, eq(taskTable.projectId, projectTable.id))
    .where(eq(taskTable.id, taskId))
    .for("share", { of: [projectTable, taskTable] });
  if (!task || (workspaceId && task.workspaceId !== workspaceId)) {
    throw new HTTPException(404, { message: "Task not found" });
  }
  if (
    workspaceId &&
    (await findInaccessibleProjectIds(userId, [task.projectId], database))
      .length
  ) {
    throw new HTTPException(403, {
      message: "You don't have access to this project",
    });
  }

  await assertAssetsAvailable(database, taskId, [...extractAssetIds(content)]);
  const [activity] = await database
    .insert(activityTable)
    .values({
      taskId,
      type: "comment",
      userId,
      content,
      ...(external
        ? {
            externalUserName: external.userName,
            externalSource: external.source,
          }
        : {}),
    })
    .returning();
  if (!activity) {
    throw new HTTPException(500, { message: "Failed to create activity" });
  }

  const [user] = await database
    .select({ name: userTable.name })
    .from(userTable)
    .where(eq(userTable.id, userId));

  const notificationInputs: Array<Parameters<typeof persistNotification>[0]> =
    [];

  // Notify any workspace members @mentioned in the comment (not the author).
  const mentionedIds = (parseMentionIds(content) ?? []).filter(
    (id) => id !== userId,
  );
  for (const mentionedId of mentionedIds) {
    notificationInputs.push({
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
  }

  if (
    task.assigneeId &&
    task.assigneeId !== userId &&
    !mentionedIds.includes(task.assigneeId)
  ) {
    notificationInputs.push({
      userId: task.assigneeId,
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
  }

  return {
    activity,
    projectId: task.projectId,
    workspaceId: task.workspaceId,
    summary: `**${user?.name}** commented:\n> ${content}`,
    notificationInputs,
  };
}

// Writes the comment and its notifications for the Assistant's durable effect.
export async function recordComment(
  database: Database,
  taskId: string,
  userId: string,
  content: string,
  options?: CommentOptions,
): Promise<RecordedComment> {
  const { notificationInputs, ...recorded } = await writeComment(
    database,
    taskId,
    userId,
    content,
    options,
  );
  const notifications: RecordedComment["notifications"] = [];
  for (const input of notificationInputs) {
    const notification = await persistNotification(input, database);
    if (notification) {
      notifications.push({ id: notification.id, userId: notification.userId });
    }
  }
  return { ...recorded, notifications };
}

async function publishCommentEvent(
  recorded: Omit<RecordedComment, "notifications">,
) {
  if (recorded.projectId) {
    await publishEvent("comment.created", {
      ...recorded.activity,
      comment: recorded.summary,
      projectId: recorded.projectId,
      workspaceId: recorded.workspaceId,
    });
  }
}

export async function publishCommentCreated(recorded: RecordedComment) {
  await publishCommentEvent(recorded);
  for (const notification of recorded.notifications)
    await dispatchNotification(notification);
}

async function createComment(
  taskId: string,
  userId: string,
  content: string,
  options?: CommentOptions,
) {
  const recorded = await db.transaction((tx) =>
    writeComment(tx, taskId, userId, content, options),
  );
  try {
    await publishCommentEvent(recorded);
  } catch {
    console.error("Failed to publish comment.created event");
  }
  for (const input of recorded.notificationInputs) {
    try {
      await createNotification(input);
    } catch {
      console.error(
        input.type === "task_mention"
          ? "Failed to create mention notification"
          : "Failed to create assignee notification",
      );
    }
  }
  return recorded.activity;
}

export default createComment;
