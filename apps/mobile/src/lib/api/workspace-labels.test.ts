import { afterEach, expect, it, vi } from "vite-plus/test";
import { loadWorkspaceLabels } from "./workspace-labels";

vi.mock("../i18n", () => ({ i18n: { t: (key: string) => key } }));
vi.mock("../session", () => ({
  sessionStore: {
    get: () => ({
      session: { serverUrl: "https://kaneo.example", token: "test" },
    }),
  },
}));

afterEach(() => vi.unstubAllGlobals());

it("requests definitions and keeps only selectable labels on older servers", async () => {
  const bug = { id: "bug", name: "Bug", color: "red", taskId: null };
  const docs = { ...bug, id: "docs", name: "docs" };
  const fetch = vi
    .fn()
    .mockResolvedValue(
      Response.json([
        { ...bug, id: "assignment", taskId: "task" },
        { ...bug, id: "pending", name: "Old", deletionStartedAt: "2026-01-01" },
        docs,
        bug,
        { ...bug, id: "duplicate" },
      ]),
    );
  vi.stubGlobal("fetch", fetch);
  await expect(loadWorkspaceLabels("workspace")).resolves.toEqual([bug, docs]);
  expect(fetch).toHaveBeenCalledExactlyOnceWith(
    "https://kaneo.example/api/label/workspace/workspace?definitionsOnly=true",
    expect.objectContaining({ method: "GET" }),
  );
});

it("propagates a denied read without retrying the full list", async () => {
  const fetch = vi
    .fn()
    .mockResolvedValue(new Response("Forbidden", { status: 403 }));
  vi.stubGlobal("fetch", fetch);
  await expect(loadWorkspaceLabels("workspace")).rejects.toMatchObject({
    status: 403,
  });
  expect(fetch).toHaveBeenCalledOnce();
});
