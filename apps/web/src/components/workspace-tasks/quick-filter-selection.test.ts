import { describe, expect, it } from "vite-plus/test";
import type { BoardFilters } from "@/lib/task-filters/board-filters";
import {
  quickFilterSelection,
  toggleQuickFilterAssignee,
} from "./quick-filter-selection";

const empty: BoardFilters = {
  status: null,
  priority: null,
  assignee: null,
  dueDate: null,
  labels: null,
  customFields: null,
  project: null,
  negated: null,
};

describe("assignee quick filter selection", () => {
  it("toggles people on and off without changing other exclusions", () => {
    const one = toggleQuickFilterAssignee(
      { ...empty, labels: ["l1"], negated: ["labels"] },
      "u1",
    );
    expect(one.assignee).toEqual(["u1"]);
    expect(quickFilterSelection(one)).toEqual(["u1"]);
    expect(one.negated).toEqual(["labels"]);
    const cleared = toggleQuickFilterAssignee(one, "u1");
    expect(cleared.assignee).toBeNull();
    expect(cleared.negated).toEqual(["labels"]);
  });

  it("shows nobody pressed under an is-not filter and starts over on click", () => {
    const excluding = { ...empty, assignee: ["u1"], negated: ["assignee"] };
    expect(quickFilterSelection(excluding)).toEqual([]);
    const next = toggleQuickFilterAssignee(excluding, "u2");
    expect(next.assignee).toEqual(["u2"]);
    expect(next.negated).toBeNull();
  });
});
