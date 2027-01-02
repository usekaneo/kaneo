import { expect, it, vi } from "vite-plus/test";
import { activityTable } from "../../database/schema";
import {
  publishTaskMutation,
  recordTaskMutation,
  type TaskBefore,
} from "./task-mutation-effects";

const publishEvent = vi.hoisted(() => vi.fn());
vi.mock("../../events", () => ({ publishEvent }));

const task: TaskBefore = {
  id: "task-1",
  projectId: "proj-1",
  title: "Initial title",
  status: "to-do",
  priority: "low",
  userId: "user-2",
  assignees: [{ id: "user-2", name: "Grace", image: null }],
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
    { status: "done", priority: "high", assignees: [] },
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
    {
      type: "unassigned",
      userId: "user-1",
      eventData: { oldAssigneeId: "user-2", oldAssignee: "Grace" },
    },
  ]);
});

it("records each person added or removed, and nobody who stays", async () => {
  const { tx, values } = transaction();
  const [grace] = task.assignees ?? [];
  await recordTaskMutation(
    tx,
    {
      ...task,
      assignees: [grace!, { id: "user-4", name: "Alan", image: null }],
    },
    {
      assignees: [
        grace!,
        { id: "user-3", name: "Ada", image: null },
        { id: "user-1", name: "Joan", image: null },
      ],
    },
    "user-1",
  );
  expect(values.mock.calls[0]?.[0]).toMatchObject([
    {
      type: "unassigned",
      userId: "user-1",
      eventData: { oldAssigneeId: "user-4", oldAssignee: "Alan" },
    },
    {
      type: "assignee_changed",
      userId: "user-1",
      eventData: {
        newAssigneeId: "user-3",
        newAssignee: "Ada",
        isSelfAssigned: false,
      },
    },
    {
      type: "assignee_changed",
      eventData: { newAssigneeId: "user-1", isSelfAssigned: true },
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

it("reports a new first assignee even if the same people stay", async () => {
  const grace = { id: "user-2", name: "Grace", image: null };
  const ada = { id: "user-3", name: "Ada", image: null };
  const assigneeEvents = () =>
    publishEvent.mock.calls.filter(([type]) => type.includes("assign"));
  const publish = (assignees: TaskBefore["assignees"]) =>
    publishTaskMutation(
      { ...task, assignees: [grace, ada] },
      { ...task, assignees },
      "user-1",
      { workspaceId: "workspace-1" },
    );

  await publish([grace, ada]);
  expect(assigneeEvents()).toEqual([]);
  await publish([ada, grace]);
  expect(assigneeEvents()).toEqual([
    [
      "task.assignee_changed",
      expect.objectContaining({
        newAssigneeId: "user-3",
        oldAssigneeIds: ["user-2", "user-3"],
        newAssigneeIds: ["user-3", "user-2"],
      }),
    ],
  ]);
});
