import type { EventChecklistItem } from "@/components/project/integrations/event-checklist/event-checklist-item";

import { z } from "zod/v4";
import { chatEventsSchema, toChatEvents } from "../chat-webhook/chat-events";

export const genericWebhookEventsSchema = chatEventsSchema.extend({
  taskDeleted: z.boolean(),
  taskMoved: z.boolean(),
  taskDueDateChanged: z.boolean(),
  taskAssigneeChanged: z.boolean(),
  taskUnassigned: z.boolean(),
  dueDateReminder: z.boolean(),
});

type GenericWebhookEvents = z.infer<typeof genericWebhookEventsSchema>;

export const GENERIC_WEBHOOK_EVENT_ITEMS: EventChecklistItem<
  keyof GenericWebhookEvents
>[] = [
  {
    id: "taskCreated",
    labelKey: "settings:genericWebhookIntegration.events.taskCreated",
  },
  {
    id: "taskDeleted",
    labelKey: "settings:genericWebhookIntegration.events.taskDeleted",
  },
  {
    id: "taskMoved",
    labelKey: "settings:genericWebhookIntegration.events.taskMoved",
  },
  {
    id: "taskStatusChanged",
    labelKey: "settings:genericWebhookIntegration.events.taskStatusChanged",
  },
  {
    id: "taskPriorityChanged",
    labelKey: "settings:genericWebhookIntegration.events.taskPriorityChanged",
  },
  {
    id: "taskTitleChanged",
    labelKey: "settings:genericWebhookIntegration.events.taskTitleChanged",
  },
  {
    id: "taskDescriptionChanged",
    labelKey:
      "settings:genericWebhookIntegration.events.taskDescriptionChanged",
  },
  {
    id: "taskAssigneeChanged",
    labelKey: "settings:genericWebhookIntegration.events.taskAssigneeChanged",
  },
  {
    id: "taskUnassigned",
    labelKey: "settings:genericWebhookIntegration.events.taskUnassigned",
  },
  {
    id: "taskDueDateChanged",
    labelKey: "settings:genericWebhookIntegration.events.taskDueDateChanged",
  },
  {
    id: "taskCommentCreated",
    labelKey: "settings:genericWebhookIntegration.events.taskCommentCreated",
  },
  {
    id: "dueDateReminder",
    labelKey: "settings:genericWebhookIntegration.events.dueDateReminder",
  },
];

export function toGenericWebhookEvents(
  events?: Partial<GenericWebhookEvents> | null,
): GenericWebhookEvents {
  return {
    ...toChatEvents(events),
    taskDeleted: events?.taskDeleted ?? false,
    taskMoved: events?.taskMoved ?? false,
    taskDueDateChanged: events?.taskDueDateChanged ?? false,
    taskAssigneeChanged: events?.taskAssigneeChanged ?? false,
    taskUnassigned: events?.taskUnassigned ?? false,
    dueDateReminder: events?.dueDateReminder ?? false,
  };
}
