import { HTTPException } from "hono/http-exception";
import { beforeEach, describe, expect, it, vi } from "vite-plus/test";
import {
  taskTable,
  userTable,
  workspaceUserTable,
} from "../../database/schema";

const mocks = vi.hoisted(() => ({
  select: vi.fn(),
  transaction: vi.fn(),
  createActivities: vi.fn(),
  publishTaskMutation: vi.fn(),
}));

vi.mock("../../database", () => ({
  default: {
    select: mocks.select,
    transaction: mocks.transaction,
  },
}));

vi.mock("../../activity/controllers/create-activities", () => ({
  default: mocks.createActivities,
}));

vi.mock("./task-mutation-effects", () => ({
  publishTaskMutation: mocks.publishTaskMutation,
}));

import bulkUpdateTasks from "./bulk-update-tasks";

const baseTask = {
  id: "task-1",
  title: "Task one",
  status: "to-do",
  priority: "low",
  projectId: "proj-1",
  userId: null,
  dueDate: null,
  workspaceId: "ws-1",
};

function setupDbMock({
  membershipRows,
  userRows,
}: {
  membershipRows: Array<{ id: string }>;
  userRows: Array<{ role: string | null }>;
}) {
  let userQueries = 0;

  mocks.select.mockImplementation(() => ({
    from: (table: unknown) => {
      if (table === taskTable) {
        return {
          innerJoin: () => ({
            where: async () => [baseTask],
          }),
        };
      }
      if (table === workspaceUserTable) {
        return {
          where: () => ({
            limit: async () => membershipRows,
          }),
        };
      }
      if (table === userTable) {
        userQueries += 1;
        return {
          where: () => ({
            limit: async () => userRows,
          }),
        };
      }
      throw new Error(`Unexpected select table: ${String(table)}`);
    },
  }));

  mocks.transaction.mockImplementation(
    async (fn: (tx: unknown) => Promise<unknown>) => {
      const tx = {
        select: () => ({
          from: () => ({
            where: () => ({
              orderBy: () => ({
                for: async () => [
                  {
                    id: baseTask.id,
                    projectId: baseTask.projectId,
                    title: baseTask.title,
                    userId: baseTask.userId,
                    priority: baseTask.priority,
                  },
                ],
              }),
            }),
          }),
        }),
        update: () => ({
          set: () => ({
            where: async () => [],
          }),
        }),
      };
      return fn(tx);
    },
  );

  return {
    getUserQueries: () => userQueries,
  };
}

describe("bulkUpdateTasks access check", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("allows a non-member instance admin (role: admin)", async () => {
    const dbState = setupDbMock({
      membershipRows: [],
      userRows: [{ role: "admin" }],
    });

    const result = await bulkUpdateTasks({
      taskIds: ["task-1"],
      operation: "updatePriority",
      value: "high",
      userId: "admin-1",
    });

    expect(result).toEqual({ success: true, updatedCount: 1 });
    expect(dbState.getUserQueries()).toBe(1);
    expect(mocks.transaction).toHaveBeenCalledTimes(1);
  });

  it("allows a non-member instance admin with comma-separated roles (role: user,admin)", async () => {
    const dbState = setupDbMock({
      membershipRows: [],
      userRows: [{ role: "user,admin" }],
    });

    const result = await bulkUpdateTasks({
      taskIds: ["task-1"],
      operation: "updatePriority",
      value: "high",
      userId: "admin-2",
    });

    expect(result).toEqual({ success: true, updatedCount: 1 });
    expect(dbState.getUserQueries()).toBe(1);
    expect(mocks.transaction).toHaveBeenCalledTimes(1);
  });

  it.each([
    { label: "regular user", userRows: [{ role: "user" }] },
    { label: "null role", userRows: [{ role: null }] },
    { label: "missing user", userRows: [] },
  ])(
    "rejects non-member $label with 403 without starting a transaction",
    async ({ userRows }) => {
      setupDbMock({
        membershipRows: [],
        userRows,
      });

      const call = bulkUpdateTasks({
        taskIds: ["task-1"],
        operation: "updatePriority",
        value: "high",
        userId: "user-1",
      });

      await expect(call).rejects.toBeInstanceOf(HTTPException);
      await expect(call).rejects.toMatchObject({
        status: 403,
        message: "You don't have access to this workspace",
      });
      expect(mocks.transaction).not.toHaveBeenCalled();
    },
  );

  it("allows an explicit workspace member without querying userTable", async () => {
    const dbState = setupDbMock({
      membershipRows: [{ id: "member-1" }],
      userRows: [],
    });

    const result = await bulkUpdateTasks({
      taskIds: ["task-1"],
      operation: "updatePriority",
      value: "high",
      userId: "member-user-1",
    });

    expect(result).toEqual({ success: true, updatedCount: 1 });
    expect(dbState.getUserQueries()).toBe(0);
    expect(mocks.transaction).toHaveBeenCalledTimes(1);
  });
});
