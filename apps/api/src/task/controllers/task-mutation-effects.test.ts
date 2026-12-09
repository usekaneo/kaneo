import { describe, expect, it, vi } from "vite-plus/test";
import { activityTable, taskReminderSentTable } from "../../database/schema";
import { recordTaskMutation, type TaskBefore } from "./task-mutation-effects";

function createMockTx(assigneeName = "Ada Lovelace") {
  const inserted: Array<{ table: unknown; values: unknown }> = [];
  const deletedTables: unknown[] = [];

  const tx = {
    insert: vi.fn((table: unknown) => ({
      values: vi.fn(async (values: unknown) => {
        inserted.push({ table, values });
        return [];
      }),
    })),
    delete: vi.fn((table: unknown) => ({
      where: vi.fn(async () => {
        deletedTables.push(table);
        return [];
      }),
    })),
    select: vi.fn(() => ({
      from: vi.fn(() => ({
        where: vi.fn(() => ({
          limit: vi.fn(async () => [{ name: assigneeName }]),
        })),
      })),
    })),
  };

  return {
    tx: tx as unknown as Parameters<typeof recordTaskMutation>[0],
    inserted,
    deletedTables,
  };
}

const baseBefore: TaskBefore = {
  id: "task-1",
  projectId: "proj-1",
  title: "Initial title",
  status: "to-do",
  priority: "low",
  userId: null,
  dueDate: null,
};

describe("recordTaskMutation", () => {
  it("records status, priority, assignee, due date, and title activities in one insert", async () => {
    const { tx, inserted, deletedTables } = createMockTx("Grace Hopper");
    const newDueDate = new Date("2026-12-20T00:00:00.000Z");

    await recordTaskMutation(
      tx,
      baseBefore,
      {
        title: "Updated title",
        status: "in-progress",
        priority: "high",
        userId: "user-2",
        dueDate: newDueDate,
      },
      "user-1",
    );

    expect(deletedTables).toEqual([taskReminderSentTable]);
    expect(inserted).toHaveLength(1);
    expect(inserted[0]?.table).toBe(activityTable);
    expect(inserted[0]?.values).toEqual([
      expect.objectContaining({
        taskId: "task-1",
        type: "title_changed",
        userId: "user-1",
        content: null,
        eventData: { oldTitle: "Initial title", newTitle: "Updated title" },
      }),
      expect.objectContaining({
        taskId: "task-1",
        type: "status_changed",
        userId: "user-1",
        content: null,
        eventData: { oldStatus: "to-do", newStatus: "in-progress" },
      }),
      expect.objectContaining({
        taskId: "task-1",
        type: "priority_changed",
        userId: "user-1",
        content: null,
        eventData: { oldPriority: "low", newPriority: "high" },
      }),
      expect.objectContaining({
        taskId: "task-1",
        type: "assignee_changed",
        userId: "user-1",
        content: null,
        eventData: {
          newAssigneeId: "user-2",
          newAssignee: "Grace Hopper",
          isSelfAssigned: false,
        },
      }),
      expect.objectContaining({
        taskId: "task-1",
        type: "due_date_changed",
        userId: "user-1",
        content: null,
        eventData: {
          oldDueDate: null,
          newDueDate: "2026-12-20T00:00:00.000Z",
        },
      }),
    ]);
  });

  it("records unassigned and self-assigned flags accurately", async () => {
    const { tx: txUnassign, inserted: unassignInserted } = createMockTx();
    await recordTaskMutation(
      txUnassign,
      { ...baseBefore, userId: "user-2" },
      { userId: null },
      "user-1",
    );
    expect(unassignInserted[0]?.values).toEqual([
      expect.objectContaining({
        taskId: "task-1",
        type: "unassigned",
        userId: "user-1",
        content: null,
        eventData: {},
      }),
    ]);

    const { tx: txSelf, inserted: selfInserted } = createMockTx();
    await recordTaskMutation(
      txSelf,
      baseBefore,
      { userId: "user-1" },
      "user-1",
      { assigneeName: "Self User" },
    );
    expect(selfInserted[0]?.values).toEqual([
      expect.objectContaining({
        taskId: "task-1",
        type: "assignee_changed",
        userId: "user-1",
        content: null,
        eventData: {
          newAssigneeId: "user-1",
          newAssignee: "Self User",
          isSelfAssigned: true,
        },
      }),
    ]);
  });

  it("does not insert or delete when no tracked fields changed", async () => {
    const dueDate = new Date("2026-12-20T00:00:00.000Z");
    const { tx, inserted, deletedTables } = createMockTx();

    await recordTaskMutation(
      tx,
      { ...baseBefore, dueDate },
      {
        title: "Initial title",
        status: "to-do",
        priority: "low",
        userId: null,
        dueDate: new Date("2026-12-20T00:00:00.000Z"),
      },
      "user-1",
    );

    expect(inserted).toHaveLength(0);
    expect(deletedTables).toHaveLength(0);
  });
});
