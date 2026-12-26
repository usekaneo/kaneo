import { PgDialect } from "drizzle-orm/pg-core";
import { beforeEach, describe, expect, it, vi } from "vite-plus/test";

const m = vi.hoisted(() => ({
  locks: vi.fn(),
  predicates: vi.fn(),
  commit: vi.fn(),
}));
vi.mock("../../../../apps/api/src/database", () => ({
  default: {
    transaction: async (apply: (database: unknown) => Promise<unknown>) => {
      const builder = {
        innerJoin: () => builder,
        where: (predicate: unknown) => {
          m.predicates(predicate);
          return builder;
        },
        for: m.locks,
      };
      const result = await apply({ select: () => ({ from: () => builder }) });
      m.commit();
      return result;
    },
  },
}));
const { withIntegrationTask } =
  await import("../../../../apps/api/src/plugins/github/services/integration-task-scope");
const integration = {
  id: "integration",
  projectId: "project",
  project: { workspaceId: "workspace" },
};
beforeEach(() => vi.clearAllMocks());
describe("integration task ownership", () => {
  it("locks and checks the integration project, workspace and task before writing", async () => {
    m.locks
      .mockResolvedValueOnce([{ id: "project" }])
      .mockResolvedValueOnce([{ id: "task" }]);
    const effect = vi.fn(async () => {
      expect(m.commit).toHaveBeenCalledOnce();
    });
    const result = await withIntegrationTask(
      "task",
      integration,
      async (_database, afterCommit) => {
        afterCommit(effect);
        expect(effect).not.toHaveBeenCalled();
        return "updated";
      },
    );
    expect(result).toBe("updated");
    expect(effect).toHaveBeenCalledOnce();
    expect(m.locks.mock.calls.map(([mode]) => mode)).toEqual([
      "key share",
      "no key update",
    ]);
    const predicates = m.predicates.mock.calls.map(([predicate]) =>
      new PgDialect().sqlToQuery(predicate),
    );
    expect(predicates).toMatchObject([
      { params: ["integration", "project", "workspace"] },
      {
        params: ["task", "project"],
        sql: expect.stringContaining('"task"."project_id"'),
      },
    ]);
  });
  it("ignores a project moved out of the authorized workspace", async () => {
    m.locks.mockResolvedValueOnce([]);
    const apply = vi.fn();
    expect(
      await withIntegrationTask("task", integration, apply),
    ).toBeUndefined();
    expect(apply).not.toHaveBeenCalled();
    expect(m.locks).toHaveBeenCalledTimes(1);
  });
  it("ignores a stale link to a task moved into a different project", async () => {
    m.locks
      .mockResolvedValueOnce([{ id: "project" }])
      .mockResolvedValueOnce([]);
    const apply = vi.fn();
    expect(
      await withIntegrationTask("task", integration, apply),
    ).toBeUndefined();
    expect(apply).not.toHaveBeenCalled();
  });
  it("does not publish an event when related writes fail", async () => {
    m.locks
      .mockResolvedValueOnce([{ id: "project" }])
      .mockResolvedValueOnce([{ id: "task" }]);
    const effect = vi.fn();
    await expect(
      withIntegrationTask(
        "task",
        integration,
        async (_database, afterCommit) => {
          afterCommit(effect);
          throw new Error("write failed");
        },
      ),
    ).rejects.toThrow("write failed");
    expect(m.commit).not.toHaveBeenCalled();
    expect(effect).not.toHaveBeenCalled();
  });
});
