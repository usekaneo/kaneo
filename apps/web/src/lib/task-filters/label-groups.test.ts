import { describe, expect, it } from "vite-plus/test";
import {
  expandLabelFilter,
  groupLabels,
  toggleLabelGroup,
} from "./label-groups";

const design = { id: "a1", name: "Design", color: "#bb87fc" };
const copy = { ...design, id: "a2", color: "#BB87FC" };
const other = { ...design, id: "b1", name: "Engineering" };
const differentColor = { ...design, id: "a3", color: "red" };
const labels = [design, other, copy, differentColor];

describe("label groups", () => {
  it("keeps the first label and group order when a later copy is selected", () => {
    const { groupsByKey, selectedGroupIds } = groupLabels(labels, [
      "b1",
      "deleted",
      "a2",
    ]);
    expect([...groupsByKey.values()]).toEqual([design, other, differentColor]);
    expect(selectedGroupIds).toEqual(["a1", "b1"]);
  });

  it("keeps all groups available with no selection", () => {
    const { groupsByKey, selectedGroupIds } = groupLabels(labels, null);
    expect([...groupsByKey.values()]).toEqual([design, other, differentColor]);
    expect(selectedGroupIds).toEqual([]);
  });

  it("toggles every copy with the same name and case-insensitive color", () => {
    const selected = toggleLabelGroup(labels, design, ["b1"]);
    expect(selected).toEqual(["b1", "a1", "a2"]);
    expect(toggleLabelGroup(labels, design, selected)).toEqual(["b1"]);
    expect(toggleLabelGroup(labels, design, ["a2"])).toBeNull();
  });

  it("expands saved copies without dropping deleted IDs or broadening an empty match", () => {
    expect(expandLabelFilter(labels, ["deleted", "a2"])).toEqual([
      "deleted",
      "a2",
      "a1",
    ]);
    expect(expandLabelFilter(labels, ["deleted"])).toEqual(["deleted"]);
  });
});
