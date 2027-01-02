import { getNotificationTask } from "../notifications/task";
import { eq } from "drizzle-orm";
import db from "../../database";
import { projectTable, userTable } from "../../database/schema";
import type {
  PluginContext,
  TaskEvent,
  TaskEventHandler,
  TaskAssigneeChangedEvent,
  TaskCommentCreatedEvent,
  TaskCreatedEvent,
  TaskDeletedEvent,
  TaskDescriptionChangedEvent,
  TaskDueDateChangedEvent,
  TaskMovedEvent,
  TaskPriorityChangedEvent,
  TaskStatusChangedEvent,
  TaskTitleChangedEvent,
  TaskUnassignedEvent,
} from "../types";
import { deliverWebhookEvent, type WebhookTarget } from "./delivery";
import type { GenericWebhookConfig, GenericWebhookEventKey } from "./config";
import { normalizeGenericWebhookConfig } from "./config";

function enabledTarget(
  context: PluginContext,
  projectId: string,
  key: GenericWebhookEventKey,
): WebhookTarget | null {
  if (context.projectId !== projectId) return null;
  const config = normalizeGenericWebhookConfig(
    context.config as GenericWebhookConfig,
  );
  return config.events?.[key]
    ? { integrationId: context.integrationId, config }
    : null;
}

async function getActor(userId: string | null): Promise<{
  id: string | null;
  name: string | null;
}> {
  if (!userId) {
    return {
      id: null,
      name: null,
    };
  }

  const [user] = await db
    .select({ id: userTable.id, name: userTable.name })
    .from(userTable)
    .where(eq(userTable.id, userId))
    .limit(1);

  return {
    id: user?.id ?? userId,
    name: user?.name ?? null,
  };
}

async function sendEvent(
  target: WebhookTarget,
  eventName: string,
  taskId: string,
  projectId: string,
  userId: string | null,
  data: Record<string, unknown>,
): Promise<boolean> {
  const task = await getNotificationTask(taskId, projectId, userId);
  if (!task) return false;

  return deliverWebhookEvent(target, eventName, taskId, projectId, {
    event: eventName,
    timestamp: new Date().toISOString(),
    integration: {
      type: "generic-webhook",
    },
    project: {
      id: task.projectId,
      name: task.projectName,
      workspaceId: task.workspaceId,
    },
    task: {
      id: task.id,
      number: task.number,
      title: task.title,
      status: task.status,
      statusName: task.columnName ?? task.status,
      priority: task.priority,
      url: task.taskUrl,
    },
    actor: { id: userId || null, name: task.actorName },
    data,
  });
}

export async function sendDueDateReminder(
  target: WebhookTarget,
  taskId: string,
  projectId: string,
  leadTimeMinutes: number,
  dueDate: Date,
  dueDateTimeZone?: string | null,
): Promise<boolean> {
  if (!target.config.events?.dueDateReminder) return false;

  return sendEvent(target, "task.due_date_reminder", taskId, projectId, null, {
    dueDate: dueDate.toISOString(),
    ...(dueDateTimeZone && { dueDateTimeZone }),
    leadTimeMinutes,
  });
}

function taskWebhook<Event extends TaskEvent>(
  key: GenericWebhookEventKey,
  name: string,
  data: (event: Event) => Record<string, unknown>,
  actor: (event: Event) => string | null = (event) => event.userId,
): TaskEventHandler<Event> {
  return async (event, context) => {
    const target = enabledTarget(context, event.projectId, key);
    if (!target) return;
    const sent = await sendEvent(
      target,
      name,
      event.taskId,
      event.projectId,
      actor(event),
      data(event),
    );
    // The description queue retries failed deliveries.
    if (!sent && key === "taskDescriptionChanged")
      throw new Error("Webhook description notification failed");
  };
}

export const handleTaskCreated = taskWebhook<TaskCreatedEvent>(
  "taskCreated",
  "task.created",
  (event) => ({
    title: event.title,
    description: event.description,
    priority: event.priority,
    status: event.status,
    number: event.number,
  }),
  (event) => event.currentUserId ?? null,
);

export const handleTaskStatusChanged = taskWebhook<TaskStatusChangedEvent>(
  "taskStatusChanged",
  "task.status_changed",
  (event) => ({
    title: event.title,
    oldStatus: event.oldStatus,
    newStatus: event.newStatus,
  }),
);

export const handleTaskPriorityChanged = taskWebhook<TaskPriorityChangedEvent>(
  "taskPriorityChanged",
  "task.priority_changed",
  (event) => ({
    title: event.title,
    oldPriority: event.oldPriority,
    newPriority: event.newPriority,
  }),
);

export const handleTaskTitleChanged = taskWebhook<TaskTitleChangedEvent>(
  "taskTitleChanged",
  "task.title_changed",
  (event) => ({
    oldTitle: event.oldTitle,
    newTitle: event.newTitle,
  }),
);

export const handleTaskDescriptionChanged =
  taskWebhook<TaskDescriptionChangedEvent>(
    "taskDescriptionChanged",
    "task.description_changed",
    (event) => ({
      oldDescription: event.oldDescription,
      newDescription: event.newDescription,
    }),
  );

export const handleTaskCommentCreated = taskWebhook<TaskCommentCreatedEvent>(
  "taskCommentCreated",
  "task.comment_created",
  (event) => ({
    comment: event.comment,
  }),
);

export const handleTaskMoved = taskWebhook<TaskMovedEvent>(
  "taskMoved",
  "task.moved",
  (event) => ({
    fromProjectId: event.fromProjectId,
    fromProjectName: event.fromProjectName,
    toProjectId: event.toProjectId,
    toProjectName: event.toProjectName,
    oldStatus: event.oldStatus,
    newStatus: event.newStatus,
  }),
);

export const handleTaskDueDateChanged = taskWebhook<TaskDueDateChangedEvent>(
  "taskDueDateChanged",
  "task.due_date_changed",
  (event) => ({
    title: event.title,
    oldDueDate: event.oldDueDate,
    newDueDate: event.newDueDate,
    ...(event.oldDueDateTimeZone && {
      oldDueDateTimeZone: event.oldDueDateTimeZone,
    }),
    ...(event.newDueDateTimeZone && {
      newDueDateTimeZone: event.newDueDateTimeZone,
    }),
  }),
);

export const handleTaskAssigneeChanged = taskWebhook<TaskAssigneeChangedEvent>(
  "taskAssigneeChanged",
  "task.assignee_changed",
  (event) => ({
    title: event.title,
    oldAssigneeId: event.oldAssignee ?? null,
    newAssigneeId: event.newAssigneeId,
    newAssignee: event.newAssignee ?? null,
    oldAssigneeIds: event.oldAssigneeIds,
    newAssigneeIds: event.newAssigneeIds,
  }),
);

export const handleTaskUnassigned = taskWebhook<TaskUnassignedEvent>(
  "taskUnassigned",
  "task.unassigned",
  (event) => ({
    title: event.title,
    oldAssigneeIds: event.oldAssigneeIds,
    newAssigneeIds: event.newAssigneeIds,
  }),
);

export async function handleTaskDeleted(
  event: TaskDeletedEvent,
  context: PluginContext,
): Promise<void> {
  const target = enabledTarget(context, event.projectId, "taskDeleted");
  if (!target) return;
  const [project] = await db
    .select({
      id: projectTable.id,
      name: projectTable.name,
      workspaceId: projectTable.workspaceId,
    })
    .from(projectTable)
    .where(eq(projectTable.id, event.projectId))
    .limit(1);

  if (!project) return;

  const actor = await getActor(event.userId);

  await deliverWebhookEvent(
    target,
    "task.deleted",
    event.taskId,
    event.projectId,
    {
      event: "task.deleted",
      timestamp: new Date().toISOString(),
      integration: {
        type: "generic-webhook",
      },
      project: {
        id: project.id,
        name: project.name,
        workspaceId: project.workspaceId,
      },
      task: {
        id: event.taskId,
        title: event.title,
      },
      actor,
      data: {},
    },
  );
}
