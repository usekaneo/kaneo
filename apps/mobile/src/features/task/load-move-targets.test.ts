import { expect, it, vi } from "vite-plus/test";
import { api } from "@/lib/api/endpoints";
import { loadMoveTargets } from "./load-move-targets";

vi.mock("@/lib/api/endpoints", () => ({ api: { projects: vi.fn() } }));

it("offers only active projects other than the task's own project", async () => {
  const target = { id: "p2", name: "Mobile", slug: "mob", workspaceId: "w" };
  vi.mocked(api.projects).mockResolvedValueOnce([
    { ...target, id: "p1" },
    { ...target, id: "p3", archivedAt: "2026-03-09" },
    target,
  ]);
  expect(await loadMoveTargets("w", "p1")).toEqual([
    { value: "p2", label: "Mobile", hint: "MOB" },
  ]);
  expect(api.projects).toHaveBeenCalledWith("w");
});

it("distinguishes a failed project request from an empty list", async () => {
  const error = new Error("Unable to load projects");
  vi.mocked(api.projects).mockRejectedValueOnce(error);
  await expect(loadMoveTargets("w", "p1")).rejects.toBe(error);
});
