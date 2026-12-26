import { HTTPException } from "hono/http-exception";
import { expect, it, vi } from "vite-plus/test";
import { createImportProject } from "./create-import-project";

const state = vi.hoisted(() => ({ attempt: 0, steps: [] as unknown[] }));

vi.mock("../../database", () => ({
  default: {
    select: () => ({ from: () => ({ where: async () => [] }) }),
    transaction: (work: (tx: number) => Promise<unknown>) =>
      work(++state.attempt),
  },
}));

vi.mock("../../project/controllers/insert-project", () => ({
  insertUnplacedProject: async (tx: number, { slug }: { slug: string }) => {
    state.steps.push([tx, "insert", slug]);
    return { id: `project-${slug}`, slug };
  },
  placeProject: async (tx: number, { projectId }: { projectId: string }) => {
    state.steps.push([tx, "place", projectId]);
    if (tx === 1) throw new HTTPException(409, { message: "taken" });
  },
}));

it("repeats the whole transaction with a new key after a placement conflict", async () => {
  const result = await createImportProject(
    {
      workspaceId: "workspace-1",
      name: "Website",
      userId: "user-1",
      preferredKey: "WEB",
    },
    async (tx, project) => {
      state.steps.push([tx, "fill", project.id]);
      return project.slug;
    },
  );

  expect(result).toBe("WEB-2");
  expect(state.steps).toEqual([
    [1, "insert", "WEB"],
    [1, "fill", "project-WEB"],
    [1, "place", "project-WEB"],
    [2, "insert", "WEB-2"],
    [2, "fill", "project-WEB-2"],
    [2, "place", "project-WEB-2"],
  ]);
});
