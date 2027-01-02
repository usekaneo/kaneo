import { and, asc, eq, notInArray, type SQL } from "drizzle-orm";
import db from "../database";
import { integrationTable } from "../database/schema";
import { subscribeToEvent } from "../events";
import { activeIntegrationCondition } from "./active-integration-condition";
import { descriptionNotificationTypes } from "./description-notifications/target";
import { reconcileProjectSync, reconcileTaskSync } from "./sync/reconcile";
import type {
  IntegrationPlugin,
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
} from "./types";

const plugins = new Map<string, IntegrationPlugin>();
let eventSubscriptionsInitialized = false;

export function registerPlugin(plugin: IntegrationPlugin): void {
  if (plugins.has(plugin.type)) {
    throw new Error(`Plugin ${plugin.type} already registered`);
  }
  plugins.set(plugin.type, plugin);
}

export function getPlugin(type: string): IntegrationPlugin | undefined {
  return plugins.get(type);
}

function taskBroadcaster<T extends TaskEvent>(
  eventType: string,
  selectHandler: (plugin: IntegrationPlugin) => TaskEventHandler<T> | undefined,
  filter?: SQL,
) {
  return async (event: T) => {
    const integrations = await db.query.integrationTable.findMany({
      columns: { id: true, type: true, projectId: true, config: true },
      where: and(
        eq(integrationTable.projectId, event.projectId),
        activeIntegrationCondition(),
        filter,
      ),
      // The repository connected first gets the task's issue.
      orderBy: [asc(integrationTable.createdAt), asc(integrationTable.id)],
    });

    for (const integration of integrations) {
      if (
        "sourceIntegrationId" in event &&
        integration.id === event.sourceIntegrationId
      )
        continue;
      const plugin = getPlugin(integration.type);
      if (!plugin) continue;
      const handler = selectHandler(plugin);
      if (!handler) continue;

      try {
        await handler(event, {
          integrationId: integration.id,
          projectId: integration.projectId,
          config: JSON.parse(integration.config),
        });
      } catch {
        // Parser and provider errors can include credentials or private content.
        console.error("Integration delivery failed", {
          integrationId: integration.id,
          type: plugin.type,
          eventType,
        });
      }
    }
  };
}

const broadcastTaskCreated = taskBroadcaster<TaskCreatedEvent>(
  "task.created",
  (plugin) => plugin.onTaskCreated,
);
export const broadcastTaskStatusChanged =
  taskBroadcaster<TaskStatusChangedEvent>(
    "task.status_changed",
    (plugin) => plugin.onTaskStatusChanged,
  );
const broadcastTaskPriorityChanged = taskBroadcaster<TaskPriorityChangedEvent>(
  "task.priority_changed",
  (plugin) => plugin.onTaskPriorityChanged,
);
export const broadcastTaskTitleChanged = taskBroadcaster<TaskTitleChangedEvent>(
  "task.title_changed",
  (plugin) => plugin.onTaskTitleChanged,
);
export const broadcastTaskDescriptionChanged =
  taskBroadcaster<TaskDescriptionChangedEvent>(
    "task.description_changed",
    (plugin) => plugin.onTaskDescriptionChanged,
    // Chat and webhook notifications were queued in the save transaction.
    notInArray(integrationTable.type, descriptionNotificationTypes),
  );
const broadcastTaskCommentCreated = taskBroadcaster<TaskCommentCreatedEvent>(
  "comment.created",
  (plugin) => plugin.onTaskCommentCreated,
);
const broadcastTaskDeleted = taskBroadcaster<TaskDeletedEvent>(
  "task.deleted",
  (plugin) => plugin.onTaskDeleted,
);
const broadcastTaskMoved = taskBroadcaster<TaskMovedEvent>(
  "task.moved",
  (plugin) => plugin.onTaskMoved,
);
const broadcastTaskDueDateChanged = taskBroadcaster<TaskDueDateChangedEvent>(
  "task.due_date_changed",
  (plugin) => plugin.onTaskDueDateChanged,
);
const broadcastTaskAssigneeChanged = taskBroadcaster<TaskAssigneeChangedEvent>(
  "task.assignee_changed",
  (plugin) => plugin.onTaskAssigneeChanged,
);
const broadcastTaskUnassigned = taskBroadcaster<TaskUnassignedEvent>(
  "task.unassigned",
  (plugin) => plugin.onTaskUnassigned,
);

export function initializeEventSubscriptions(): void {
  if (eventSubscriptionsInitialized) return;

  // Forward only each integration event's fields, never the full internal payload.
  subscribeToEvent<TaskCreatedEvent>("task.created", (data) =>
    broadcastTaskCreated({
      taskId: data.taskId,
      projectId: data.projectId,
      userId: data.userId,
      currentUserId: data.currentUserId,
      title: data.title,
      description: data.description,
      priority: data.priority,
      status: data.status,
      number: data.number,
    }),
  );
  subscribeToEvent<TaskStatusChangedEvent>("task.status_changed", (data) =>
    broadcastTaskStatusChanged({
      sourceIntegrationId: data.sourceIntegrationId,
      taskId: data.taskId,
      projectId: data.projectId,
      userId: data.userId,
      oldStatus: data.oldStatus,
      newStatus: data.newStatus,
      title: data.title,
    }),
  );
  subscribeToEvent<TaskPriorityChangedEvent>("task.priority_changed", (data) =>
    broadcastTaskPriorityChanged({
      taskId: data.taskId,
      projectId: data.projectId,
      userId: data.userId,
      oldPriority: data.oldPriority,
      newPriority: data.newPriority,
      title: data.title,
    }),
  );
  subscribeToEvent<TaskTitleChangedEvent>("task.title_changed", (data) =>
    broadcastTaskTitleChanged({
      sourceIntegrationId: data.sourceIntegrationId,
      taskId: data.taskId,
      projectId: data.projectId,
      userId: data.userId,
      oldTitle: data.oldTitle,
      newTitle: data.newTitle,
    }),
  );
  subscribeToEvent<TaskDescriptionChangedEvent>(
    "task.description_changed",
    (data) =>
      broadcastTaskDescriptionChanged({
        sourceIntegrationId: data.sourceIntegrationId,
        taskId: data.taskId,
        projectId: data.projectId,
        userId: data.userId,
        oldDescription: data.oldDescription,
        newDescription: data.newDescription,
      }),
  );
  subscribeToEvent<TaskCommentCreatedEvent>("comment.created", (data) =>
    broadcastTaskCommentCreated({
      taskId: data.taskId,
      projectId: data.projectId,
      userId: data.userId,
      comment: data.comment,
    }),
  );
  subscribeToEvent<TaskDeletedEvent>("task.deleted", (data) =>
    broadcastTaskDeleted({
      taskId: data.taskId,
      projectId: data.projectId,
      userId: data.userId,
      title: data.title,
    }),
  );
  subscribeToEvent<Omit<TaskMovedEvent, "projectId">>("task.moved", (data) =>
    broadcastTaskMoved({
      taskId: data.taskId,
      projectId: data.toProjectId,
      userId: data.userId,
      fromProjectId: data.fromProjectId,
      fromProjectName: data.fromProjectName,
      toProjectId: data.toProjectId,
      toProjectName: data.toProjectName,
      oldStatus: data.oldStatus,
      newStatus: data.newStatus,
    }),
  );
  subscribeToEvent<TaskDueDateChangedEvent>("task.due_date_changed", (data) =>
    broadcastTaskDueDateChanged({
      taskId: data.taskId,
      projectId: data.projectId,
      userId: data.userId,
      title: data.title,
      oldDueDate: data.oldDueDate,
      newDueDate: data.newDueDate,
      oldDueDateTimeZone: data.oldDueDateTimeZone,
      newDueDateTimeZone: data.newDueDateTimeZone,
    }),
  );
  subscribeToEvent<TaskAssigneeChangedEvent>("task.assignee_changed", (data) =>
    broadcastTaskAssigneeChanged({
      taskId: data.taskId,
      projectId: data.projectId,
      userId: data.userId,
      title: data.title,
      oldAssignee: data.oldAssignee,
      newAssignee: data.newAssignee,
      newAssigneeId: data.newAssigneeId,
      oldAssigneeIds: data.oldAssigneeIds,
      newAssigneeIds: data.newAssigneeIds,
    }),
  );
  subscribeToEvent<TaskUnassignedEvent>("task.unassigned", (data) =>
    broadcastTaskUnassigned({
      taskId: data.taskId,
      projectId: data.projectId,
      userId: data.userId,
      title: data.title,
      oldAssigneeIds: data.oldAssigneeIds,
      newAssigneeIds: data.newAssigneeIds,
    }),
  );

  for (const event of [
    "task.label_created",
    "task.label_deleted",
    "task.label_assigned",
    "task.label_unassigned",
    "task.labels_updated",
  ]) {
    subscribeToEvent<{ projectId: string; taskId: string }>(
      event,
      async (data) => {
        await reconcileTaskSync(data.projectId, data.taskId);
      },
    );
  }
  subscribeToEvent<{ taskId: string; toProjectId: string }>(
    "task.moved",
    async (data) => {
      await reconcileTaskSync(data.toProjectId, data.taskId, undefined, {
        includeLegacyGithub: true,
      });
    },
  );
  for (const event of [
    "integration.sync_rules_changed",
    "integration.sync_labels_changed",
  ]) {
    subscribeToEvent<{ projectId: string; integrationId?: string }>(
      event,
      (data) => reconcileProjectSync(data.projectId, data.integrationId),
    );
  }

  eventSubscriptionsInitialized = true;
}
