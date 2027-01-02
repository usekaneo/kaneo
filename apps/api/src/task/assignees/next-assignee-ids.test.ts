import { describe, expect, it } from "vite-plus/test";
import { nextAssigneeIds } from "./next-assignee-ids";

describe("nextAssigneeIds", () => {
  it("adds once and keeps the existing order", () => {
    expect(nextAssigneeIds(["a", "b"], { add: "c" })).toEqual(["a", "b", "c"]);
    expect(nextAssigneeIds(["a", "b"], { add: "a" })).toEqual(["a", "b"]);
  });

  it("removes one person and keeps the others", () => {
    expect(nextAssigneeIds(["a", "b"], { remove: "a" })).toEqual(["b"]);
  });

  it("replaces everyone, ignoring blanks and repeats", () => {
    expect(nextAssigneeIds(["a"], { replace: ["b", " b ", "", "c"] })).toEqual([
      "b",
      "c",
    ]);
  });

  it("keeps the others when a single-assignee client repeats the first", () => {
    expect(nextAssigneeIds(["a", "b"], { single: "a" })).toEqual(["a", "b"]);
  });

  it("replaces everyone when a single-assignee client picks or clears", () => {
    expect(nextAssigneeIds(["a", "b"], { single: "b" })).toEqual(["b"]);
    expect(nextAssigneeIds(["a", "b"], { single: null })).toEqual([]);
  });
});
