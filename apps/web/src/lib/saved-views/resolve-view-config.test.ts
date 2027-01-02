import { describe, expect, it } from "vite-plus/test";
import type { SavedViewConfig } from "@/fetchers/saved-view";
import { resolveViewConfig } from "./resolve-view-config";
import { sameViewConfig } from "./same-view-config";

const config: SavedViewConfig = {
  layout: "board",
  sort: { field: "position", direction: "asc" },
  filters: {
    status: ["to-do", "gone"],
    priority: ["high"],
    assignee: ["gone"],
    dueDate: null,
    startDate: null,
    labels: ["gone"],
    customFields: { kept: ["A"], gone: ["B"] },
    negated: ["assignee", "customField:gone", "customField:kept"],
  },
  includeSubtasks: null,
  display: {
    showTaskNumbers: true,
    showAssignees: true,
    showDueDates: true,
    showLabels: true,
    showPriority: true,
    showTaskItemCounts: true,
    hiddenCardFieldIds: ["kept", "gone"],
  },
};

describe("resolveViewConfig", () => {
  it("drops deleted records together with their negation", () => {
    const { filters, display } = resolveViewConfig(config, {
      statuses: new Set(["to-do", "done"]),
      assignees: new Set(["ada", "unassigned"]),
      labels: [{ id: "bug", name: "Bug", color: "red" }],
      customFieldIds: new Set(["kept"]),
    });
    expect(filters).toEqual({
      status: ["to-do"],
      priority: ["high"],
      assignee: null,
      dueDate: null,
      startDate: null,
      labels: null,
      customFields: { kept: ["A"] },
      negated: ["customField:kept"],
    });
    expect(display.hiddenCardFieldIds).toEqual(["kept"]);
  });

  it("keeps everything while the project is still loading", () => {
    expect(resolveViewConfig(config, {})).toEqual(config);
  });

  it("finds a label through any of its copies", () => {
    const view = {
      ...config,
      filters: { ...config.filters, labels: ["deleted-copy", "task-copy"] },
    };
    const labels = [
      { id: "definition", name: "Bug", color: "red" },
      { id: "task-copy", name: "Bug", color: "RED" },
    ];
    expect(resolveViewConfig(view, { labels }).filters.labels).toEqual([
      "definition",
    ]);
  });
});

describe("sameViewConfig", () => {
  it("ignores the order of selected values but not the sort", () => {
    const reordered = {
      ...config,
      filters: { ...config.filters, status: ["gone", "to-do"] },
    };
    expect(sameViewConfig(config, reordered)).toBe(true);
    expect(
      sameViewConfig(config, {
        ...config,
        sort: { field: "position", direction: "desc" },
      }),
    ).toBe(false);
  });
});
