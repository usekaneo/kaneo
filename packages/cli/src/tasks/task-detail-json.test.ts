import { describe, expect, it } from "vite-plus/test";
import { resolvedTask } from "../task-view/test-task-view.js";
import { toTaskDetailJson } from "./task-detail-json.js";

describe("toTaskDetailJson", () => {
  const { recurrence, ...legacyTask } = resolvedTask.task;

  it("flattens the task, project and column", () => {
    expect(toTaskDetailJson(resolvedTask)).toEqual({
      id: "t12",
      ticketId: "KAN-12",
      number: 12,
      title: "Fix login redirect after device approval",
      description: resolvedTask.task.description,
      status: "in-progress",
      statusName: "In Progress",
      priority: "urgent",
      assignee: { id: "u1", name: "Ada Lovelace" },
      assignees: [{ id: "u1", name: "Ada Lovelace" }],
      dueDate: resolvedTask.task.dueDate,
      startDate: resolvedTask.task.startDate,
      recurrence,
      createdAt: resolvedTask.task.createdAt,
      projectId: "p1",
      projectKey: "KAN",
      projectName: "Kaneo Web",
      workspaceId: "ws_1",
      url: "https://kaneo.test/dashboard/workspace/ws_1/project/p1/task/t12",
    });
  });

  it("keeps legacy response fields nullable and falls back to the status slug", () => {
    const json = toTaskDetailJson({
      ...resolvedTask,
      task: {
        ...legacyTask,
        assigneeId: null,
        assigneeName: null,
        status: "planned",
      },
      ticketId: null,
    });
    expect(json.recurrence).toBeNull();
    expect(json.statusName).toBe("planned");
    expect(json.assignee).toBeNull();
    expect(json.ticketId).toBeNull();
  });
});
