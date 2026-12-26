import { expect, it, vi } from "vite-plus/test";

const mocks = vi.hoisted(() => ({
  findFirst: vi.fn(),
  delete: vi.fn(),
  select: vi.fn(),
  queueStorageCleanup: vi.fn(),
  publishEvent: vi.fn(),
  getProjectSubtaskParentProjects: vi.fn(),
  getProjectSubtaskChildProjects: vi.fn(),
}));
vi.mock("../../../apps/api/src/database", () => ({
  default: {
    query: { projectTable: { findFirst: mocks.findFirst } },
    transaction: (fn: (tx: unknown) => Promise<unknown>) =>
      fn({ select: mocks.select, delete: mocks.delete }),
  },
}));
vi.mock("../../../apps/api/src/storage/cleanup-queue", () => ({
  queueStorageCleanup: mocks.queueStorageCleanup,
}));
vi.mock("../../../apps/api/src/events", () => ({
  publishEvent: mocks.publishEvent,
}));
vi.mock("../../../apps/api/src/task/get-subtask-parent-projects", () => ({
  getProjectSubtaskParentProjects: mocks.getProjectSubtaskParentProjects,
  getProjectSubtaskChildProjects: mocks.getProjectSubtaskChildProjects,
}));
import deleteProject from "../../../apps/api/src/project/controllers/delete-project";

it("queues all attachment keys and the background before the cascade", async () => {
  const project = {
    id: "project-1",
    workspaceId: "workspace-1",
    backgroundObjectKey: "background",
  };
  mocks.findFirst.mockResolvedValue(project);
  mocks.select
    .mockReturnValueOnce({
      from: () => ({ where: () => ({ for: async () => [project] }) }),
    })
    .mockReturnValueOnce({
      from: () => ({
        where: async () => [
          { objectKey: "attachment-a" },
          { objectKey: "attachment-b" },
        ],
      }),
    });
  mocks.delete.mockReturnValue({
    where: () => ({ returning: async () => [project] }),
  });
  mocks.getProjectSubtaskParentProjects.mockResolvedValue([
    { projectId: "parent-project" },
  ]);
  mocks.getProjectSubtaskChildProjects.mockResolvedValue([
    { projectId: "child-project" },
    { projectId: "parent-project" },
  ]);

  await expect(
    deleteProject("project-1", "workspace-1"),
  ).resolves.toMatchObject({ id: "project-1" });
  expect(mocks.queueStorageCleanup).toHaveBeenCalledWith(expect.anything(), [
    "attachment-a",
    "attachment-b",
    "background",
  ]);
  expect(mocks.queueStorageCleanup.mock.invocationCallOrder[0]).toBeLessThan(
    mocks.delete.mock.invocationCallOrder[0],
  );
  expect(mocks.publishEvent).toHaveBeenCalledWith("subtask-parents.refresh", {
    projects: [{ projectId: "parent-project" }, { projectId: "child-project" }],
  });
});
