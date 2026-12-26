import { beforeEach, describe, expect, it, vi } from "vite-plus/test";
import {
  taskTable,
  userTable,
  workspaceUserTable,
} from "../../database/schema";
import bulkUpdateTasks from "./bulk-update-tasks";

const db = vi.hoisted(() => ({ select: vi.fn(), transaction: vi.fn() }));
vi.mock("../../database", () => ({ default: db }));
vi.mock("./task-mutation-effects", () => ({ publishTaskMutation: vi.fn() }));

const task = { id: "task-1", projectId: "proj-1", workspaceId: "ws-1" };
const input = {
  taskIds: [task.id],
  operation: "updatePriority" as const,
  value: "high",
  userId: "user-1",
};

function setupAccess(users: { role: string | null }[], member = false) {
  const lookupUser = vi.fn(async () => users);
  db.select.mockReturnValue({
    from(table: unknown) {
      if (table === taskTable)
        return { innerJoin: () => ({ where: async () => [task] }) };
      if (table === workspaceUserTable)
        return {
          where: () => ({
            limit: async () => (member ? [{ id: "member" }] : []),
          }),
        };
      if (table === userTable) return { where: () => ({ limit: lookupUser }) };
      throw new Error("Unexpected table");
    },
  });
  return lookupUser;
}

describe("bulkUpdateTasks access check", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    db.transaction.mockResolvedValue([task]);
  });

  it.each(["user,admin", "admin,user"])(
    "allows a non-member instance admin with role list %s",
    async (role) => {
      const lookupUser = setupAccess([{ role }]);
      await bulkUpdateTasks(input);
      expect(lookupUser).toHaveBeenCalledOnce();
      expect(db.transaction).toHaveBeenCalledOnce();
    },
  );

  it.each([
    { label: "regular user", users: [{ role: "user" }] },
    { label: "workspace owner", users: [{ role: "user,owner" }] },
    { label: "lookalike role", users: [{ role: "administrator" }] },
    { label: "padded role", users: [{ role: " admin ,user" }] },
    { label: "null role", users: [{ role: null }] },
    { label: "missing user", users: [] },
  ])("rejects a non-member with $label before writing", async ({ users }) => {
    setupAccess(users);
    await expect(bulkUpdateTasks(input)).rejects.toMatchObject({ status: 403 });
    expect(db.transaction).not.toHaveBeenCalled();
  });

  it("allows a member without querying the instance role", async () => {
    const lookupUser = setupAccess([], true);
    await bulkUpdateTasks(input);
    expect(lookupUser).not.toHaveBeenCalled();
    expect(db.transaction).toHaveBeenCalledOnce();
  });
});
