import { expect, it, vi } from "vite-plus/test";
import { importNumberedProviderCollections } from "./numbered-provider-import";

const emptyCollection = {
  name: "pull requests",
  pageSize: 1,
  load: async () => [],
  identify: String,
  apply: async () => {},
};

it("processes each page before requesting the next and reports partial progress", async () => {
  const applied: string[] = [];
  const load = vi.fn(async (page: number) => {
    if (page === 1) return ["first", "bad"];
    expect(applied).toEqual(["first", "bad"]);
    throw new Error("upstream unavailable");
  });
  const result = await importNumberedProviderCollections(
    {
      name: "issues",
      pageSize: 2,
      load,
      identify: String,
      async apply(item) {
        applied.push(item);
        if (item === "bad") throw new Error("invalid item");
        return "imported";
      },
    },
    emptyCollection,
  );
  expect(result).toEqual({
    imported: 1,
    updated: 0,
    skipped: 0,
    errors: ["bad: invalid item", "issues page 2: upstream unavailable"],
  });
});

it("reports truncated collections without applying the probe page", async () => {
  const apply = vi.fn(async (): Promise<"updated"> => "updated");
  const result = await importNumberedProviderCollections(
    {
      name: "issues",
      pageSize: 1,
      maxPages: 2,
      load: async (page) => [page],
      identify: String,
      apply,
    },
    emptyCollection,
  );
  expect(apply.mock.calls).toEqual([[1], [2]]);
  expect(result.updated).toBe(2);
  expect(result.errors).toEqual([
    "issues import stopped after 2 pages. More records remain.",
  ]);
});
