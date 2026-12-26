import { expect, it, vi } from "vite-plus/test";
import { activityTable } from "../../database/schema";
import { recordTaskMutation, type TaskBefore } from "./task-mutation-effects";

const task: TaskBefore = {
  id: "task-1",
  projectId: "proj-1",
  title: "Initial title",
  status: "to-do",
  priority: "low",
  userId: "user-2",
  dueDate: new Date("2026-12-20"),
};

function transaction() {
  const values = vi.fn();
  const insert = vi.fn(() => ({ values }));
  const remove = vi.fn();
  const tx = { insert, delete: remove } as unknown as Parameters<
    typeof recordTaskMutation
  >[0];
  return { tx, insert, values, remove };
}

it("batches status, priority and unassignment in one activity insert", async () => {
  const { tx, insert, values } = transaction();
  await recordTaskMutation(
    tx,
    task,
    { status: "done", priority: "high", userId: null },
    "user-1",
  );
  expect(insert).toHaveBeenCalledExactlyOnceWith(activityTable);
  expect(values.mock.calls[0]?.[0]).toMatchObject([
    {
      type: "status_changed",
      eventData: { oldStatus: "to-do", newStatus: "done" },
    },
    {
      type: "priority_changed",
      eventData: { oldPriority: "low", newPriority: "high" },
    },
    { type: "unassigned", userId: "user-1" },
  ]);
});

it("attributes a reassignment to its actor", async () => {
  const { tx, values } = transaction();
  await recordTaskMutation(tx, task, { userId: "user-3" }, "user-1", {
    assigneeName: "Ada",
  });
  expect(values.mock.calls[0]?.[0]).toMatchObject([
    {
      type: "assignee_changed",
      userId: "user-1",
      eventData: {
        newAssigneeId: "user-3",
        newAssignee: "Ada",
        isSelfAssigned: false,
      },
    },
  ]);
});

it("preserves reminders and history for an unchanged due date", async () => {
  const { tx, insert, remove } = transaction();
  await recordTaskMutation(
    tx,
    task,
    { dueDate: new Date("2026-12-20") },
    "user-1",
  );
  expect(insert).not.toHaveBeenCalled();
  expect(remove).not.toHaveBeenCalled();
});
