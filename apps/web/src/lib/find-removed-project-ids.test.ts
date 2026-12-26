import { expect, it } from "vite-plus/test";
import { findRemovedProjectIds } from "./find-removed-project-ids";

it("returns projects missing from the refreshed list", () => {
  expect(
    findRemovedProjectIds(
      [{ id: "kept" }, { id: "removed" }, { id: "also-removed" }],
      [{ id: "kept" }, { id: "added" }],
    ),
  ).toEqual(["removed", "also-removed"]);
});

it("removes nothing when the refreshed list is unknown", () => {
  expect(findRemovedProjectIds([{ id: "kept" }], undefined)).toEqual([]);
});
