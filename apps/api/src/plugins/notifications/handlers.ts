import type { IntegrationPlugin, PluginContext } from "../types";
import { fieldLabel, truncate } from "./format";
import type { defaultNotificationEvents } from "./settings";
import { getNotificationTask, type NotificationTask } from "./task";

type EventKey = keyof typeof defaultNotificationEvents;
type NotificationTarget = {
  projectId: string;
  taskId: string;
  userId: string | null;
};

export function notificationHandlers<
  Config extends { events?: Partial<Record<EventKey, boolean>> },
>(
  normalize: (config: Config) => Config | null,
  send: (
    config: Config,
    title: string,
    body: string,
    task: NotificationTask,
  ) => Promise<void | boolean>,
  emphasis: "" | "*" | "**" = "",
) {
  const highlight = (value: string) => `${emphasis}${value}${emphasis}`;

  async function notify(
    context: PluginContext,
    event: NotificationTarget,
    key: EventKey,
    title: string,
    body: () => string,
  ) {
    const config = normalize(context.config as Config);
    if (!config) {
      console.error("Invalid integration configuration", {
        integrationId: context.integrationId,
        projectId: event.projectId,
        taskId: event.taskId,
        event: key,
      });
      return;
    }
    if (!config.events?.[key]) return;
    const task = await getNotificationTask(
      event.taskId,
      event.projectId,
      event.userId,
    );
    if (!task) return;
    const sent = await send(config, title, body(), task);
    // Discord and Telegram handle immediate failures locally. The description
    // worker must see a failure to retain the delivery for a retry.
    if (sent === false && key === "taskDescriptionChanged") {
      throw new Error("Description notification failed");
    }
  }

  return {
    onTaskCreated: (event, context) =>
      notify(
        context,
        { ...event, userId: event.currentUserId ?? null },
        "taskCreated",
        "New task created",
        () => `A new task was added: ${highlight(event.title)}`,
      ),
    onTaskStatusChanged: (event, context) =>
      notify(
        context,
        event,
        "taskStatusChanged",
        "Task status changed",
        () =>
          `${highlight(event.title)} moved from ${highlight(fieldLabel(event.oldStatus))} to ${highlight(fieldLabel(event.newStatus))}.`,
      ),
    onTaskPriorityChanged: (event, context) =>
      notify(
        context,
        event,
        "taskPriorityChanged",
        "Task priority changed",
        () =>
          `${highlight(event.title)} changed from ${highlight(fieldLabel(event.oldPriority))} to ${highlight(fieldLabel(event.newPriority))}.`,
      ),
    onTaskTitleChanged: (event, context) =>
      notify(
        context,
        event,
        "taskTitleChanged",
        "Task title changed",
        () =>
          `Task renamed from ${highlight(truncate(event.oldTitle, 120))} to ${highlight(truncate(event.newTitle, 120))}.`,
      ),
    onTaskDescriptionChanged: (event, context) =>
      notify(
        context,
        event,
        "taskDescriptionChanged",
        "Task description changed",
        () =>
          event.newDescription
            ? `The task description was updated: ${truncate(event.newDescription.replace(/\s+/g, " "), 160)}`
            : "The task description was updated.",
      ),
    onTaskCommentCreated: (event, context) =>
      notify(context, event, "taskCommentCreated", "New task comment", () =>
        truncate(event.comment.replace(/\s+/g, " "), 200),
      ),
  } satisfies Partial<IntegrationPlugin>;
}
