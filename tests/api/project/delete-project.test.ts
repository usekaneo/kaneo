import { expect, it, vi } from "vite-plus/test";

const publishEvent = vi.hoisted(() => vi.fn());
vi.mock("../../../apps/api/src/events", () => ({ publishEvent }));
vi.mock("../../../apps/api/src/storage/cleanup-queue", () => ({
  queueStorageCleanup: async () => {},
}));
vi.mock("../../../apps/api/src/database", () => {
  const project = { id: "removed", workspaceId: "workspace" };
  const tx = {
    select: (columns?: unknown) =>
      columns
        ? { from: () => ({ where: async () => [] }) }
        : { from: () => ({ where: () => ({ for: async () => [project] }) }) },
    delete: () => ({ where: () => ({ returning: async () => [project] }) }),
  };
  return {
    default: {
      query: { projectTable: { findFirst: async () => project } },
      transaction: (run: (db: unknown) => unknown) => run(tx),
    },
  };
});
vi.mock("../../../apps/api/src/task/get-subtask-parent-projects", () => ({
  getProjectSubtaskParentProjects: async () => [
    { projectId: "parent" },
    { projectId: "removed" },
  ],
  getProjectSubtaskChildProjects: async () => [
    { projectId: "child" },
    { projectId: "parent" },
  ],
}));
import deleteProject from "../../../apps/api/src/project/controllers/delete-project";

it("refreshes surviving parent and child projects just once", async () => {
  await deleteProject("removed", "workspace");
  expect(publishEvent).toHaveBeenCalledExactlyOnceWith(
    "subtask-parents.refresh",
    {
      projects: [{ projectId: "parent" }, { projectId: "child" }],
    },
  );
});
