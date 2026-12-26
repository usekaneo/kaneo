import { describe, expect, it } from "vite-plus/test";
import {
  groupLabels,
  expandLabelFilter,
  isLabelGroupSelected,
  toggleLabelGroup,
} from "./label-groups";

const design = { id: "a1", name: "Design", color: "#bb87fc" };
const copy = { ...design, id: "a2", color: "#BB87FC" };
const other = { ...design, id: "b1", name: "Engineering" };
const differentColor = { ...design, id: "a3", color: "red" };
const labels = [design, copy, other, differentColor];

describe("label groups", () => {
  it("groups by name and case-insensitive color when selecting and clearing", () => {
    expect(groupLabels(labels)).toEqual([design, other, differentColor]);
    const selected = toggleLabelGroup(labels, design, ["b1"]);
    expect(selected).toEqual(["b1", "a1", "a2"]);
    expect(toggleLabelGroup(labels, design, selected)).toEqual(["b1"]);
    expect(isLabelGroupSelected(labels, design, ["a2"])).toBe(true);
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
