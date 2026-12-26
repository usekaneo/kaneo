import { describe, expect, it } from "vite-plus/test";
import type { RawNotification } from "../api/notifications.js";
import { normalizeNotification } from "./normalize-notification.js";
import { toNotificationJson } from "./notification-json.js";

const webUrl = "https://kaneo.test";
const noTasks = { tasks: new Map(), projectSlugs: new Map() };

function raw(overrides: Partial<RawNotification> = {}): RawNotification {
  return {
    id: "n1",
    title: null,
    content: null,
    type: "task_assignee_changed",
    eventData: {
      taskTitle: "Fix login redirect",
      projectId: "p1",
      workspaceId: "ws_1",
    },
    isRead: false,
    resourceId: "t1",
    resourceType: "task",
    createdAt: "2026-10-08T10:00:00.000Z",
    ...overrides,
  };
}

describe("normalizeNotification", () => {
  it("uses the current task title and ticket in assignment JSON", () => {
    const task = { id: "t1", projectId: "p1", number: 12, title: "New title" };
    const lookup = {
      tasks: new Map([[task.id, task]]),
      projectSlugs: new Map([["p1", "kan"]]),
    };
    expect(
      toNotificationJson(normalizeNotification(raw()), lookup, webUrl),
    ).toEqual({
      id: "n1",
      type: "task_assignee_changed",
      title: "Task assigned to you",
      message: "Fix login redirect",
      read: false,
      createdAt: "2026-10-08T10:00:00.000Z",
      workspaceId: "ws_1",
      task: {
        id: "t1",
        ticketId: "KAN-12",
        title: "New title",
        url: "https://kaneo.test/dashboard/workspace/ws_1/project/p1/task/t1",
      },
    });
  });

  it("keeps the original task and URL when lookup fails", () => {
    const view = normalizeNotification(raw());
    expect(toNotificationJson(view, noTasks, webUrl).task).toEqual({
      id: "t1",
      ticketId: null,
      title: "Fix login redirect",
      url: "https://kaneo.test/dashboard/workspace/ws_1/project/p1/task/t1",
    });
  });

  it("describes status changes with readable column names", () => {
    const view = normalizeNotification(
      raw({
        type: "task_status_changed",
        eventData: {
          taskTitle: "Ship it",
          oldStatus: "in-progress",
          newStatus: "done",
        },
      }),
    );
    expect(view.message).toBe('"Ship it" moved from In progress to Done');
  });

  it("keeps comment attribution and a single-line preview", () => {
    expect(
      normalizeNotification(
        raw({
          type: "task_comment",
          eventData: {
            taskTitle: "Ship it",
            commenterName: "Grace",
            commentPreview: "Looks good,\nmerging",
          },
        }),
      ),
    ).toMatchObject({
      title: "Grace commented on your task",
      message: "Ship it: Looks good, merging",
    });
  });

  it("avoids a zero-minute countdown for an imminent deadline", () => {
    expect(
      normalizeNotification(
        raw({
          type: "due_date_reminder",
          eventData: { taskTitle: "Ship it", leadTimeMinutes: 0 },
        }),
      ).message,
    ).toBe("Ship it is due soon");
  });

  it.each([
    [120, "2 hours"],
    [1441, "1 day, 1 minute"],
    [43199, "29 days, 23 hours, 59 minutes"],
  ] as const)("formats %i remaining minutes", (leadTimeMinutes, expected) => {
    expect(
      normalizeNotification(
        raw({
          type: "due_date_reminder",
          eventData: { taskTitle: "Ship it", leadTimeMinutes },
        }),
      ).message,
    ).toBe(`Ship it is due in ${expected}`);
  });

  it("falls back to the stored title and content", () => {
    expect(
      normalizeNotification(
        raw({
          type: "info",
          title: "Heads up",
          content: "Maintenance tonight",
          eventData: null,
          isRead: null,
          resourceId: null,
          resourceType: null,
        }),
      ),
    ).toMatchObject({
      title: "Heads up",
      message: "Maintenance tonight",
      read: false,
      taskId: null,
    });
  });

  it("names unknown types when there is no title", () => {
    expect(
      normalizeNotification(
        raw({ type: "custom_event", eventData: undefined, resourceType: null }),
      ).title,
    ).toBe("Custom event");
  });

  it("points workspace notifications at their workspace", () => {
    const view = normalizeNotification(
      raw({
        type: "workspace_created",
        eventData: { workspaceName: "Acme Studio" },
        resourceId: "ws_9",
        resourceType: "workspace",
      }),
    );
    expect(toNotificationJson(view, noTasks, webUrl)).toMatchObject({
      workspaceId: "ws_9",
      task: null,
    });
  });
});
