import { describe, expect, it } from "vite-plus/test";
import { assigneeMenuOptions } from "./assignee-menu-options";

const members = ["user-1", "user-2", "user-3"].map((id) => ({
  id,
  name: id,
  email: null,
  image: null,
}));

function selectedValues(selectedIds: string[], unassigned = false) {
  return assigneeMenuOptions(members, selectedIds, unassigned, "Unassigned")
    .filter((option) => option.selected)
    .map((option) => option.value);
}

describe("assigneeMenuOptions", () => {
  it("marks unassigned when nobody is assigned", () => {
    expect(selectedValues([], true)).toEqual([""]);
  });

  it("marks every assigned member", () => {
    expect(selectedValues(["user-3", "user-1"])).toEqual(["user-1", "user-3"]);
  });

  it("marks nothing when the selection is mixed", () => {
    expect(selectedValues([])).toEqual([]);
  });
});
