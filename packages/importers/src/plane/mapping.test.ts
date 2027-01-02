import { describe, expect, it } from "vite-plus/test";
import type { PlaneState, PlaneWorkItem } from "./client.js";
import { mapColumns, mapPlaneProject } from "./mapping.js";

const states: PlaneState[] = [
  { id: "s-done", name: "Done", group: "completed", sequence: 50000 },
  { id: "s-todo", name: "Todo", group: "unstarted", sequence: 25000 },
  { id: "s-cancel", name: "Cancelled", group: "cancelled", sequence: 60000 },
  { id: "s-review", name: "In Review", group: "started", sequence: 45000 },
  { id: "s-progress", name: "In Progress", group: "started", sequence: 35000 },
  { id: "s-backlog", name: "Backlog", group: "backlog", sequence: 15000 },
  { id: "s-triage", name: "Triage", group: "triage", sequence: 10 },
  { id: "unknown", name: "Mystery", group: "custom", sequence: 1 },
];

function item(
  overrides: Partial<PlaneWorkItem> & { id: string },
): PlaneWorkItem {
  return {
    name: overrides.id,
    description_html: "<p></p>",
    priority: "none",
    state: "s-todo",
    assignees: [],
    labels: [],
    parent: null,
    sort_order: 65535,
    ...overrides,
  };
}

describe("mapColumns", () => {
  it("orders states by group then sequence and marks final groups", () => {
    expect(mapColumns(states)).toEqual([
      { key: "s-todo", name: "Todo", isFinal: false },
      { key: "s-progress", name: "In Progress", isFinal: false },
      { key: "s-review", name: "In Review", isFinal: false },
      { key: "s-done", name: "Done", isFinal: true },
      { key: "s-cancel", name: "Cancelled", isFinal: true },
      { key: "unknown", name: "Mystery", isFinal: false },
    ]);
  });
});

describe("mapPlaneProject", () => {
  it("orders tasks by column then sort order and maps fields", () => {
    const result = mapPlaneProject({
      project: { id: "p1", name: "Website" },
      states,
      labels: [],
      members: [],
      comments: new Map(),
      workItems: [
        item({ id: "done", state: "s-done", sort_order: 1, priority: "low" }),
        item({
          id: "todo-b",
          state: "s-todo",
          sort_order: 200,
          priority: "unknown",
        }),
        item({
          id: "todo-a",
          name: "  Write copy ",
          state: "s-todo",
          sort_order: 100,
          priority: "high",
          description_html: "<h2>Plan</h2><ul><li><p>draft</p></li></ul>",
          start_date: "2026-01-05",
          target_date: "2026-01-09",
          created_at: "2026-01-01T10:00:00.000000Z",
          sequence_id: 12,
        }),
        item({ id: "stateless", state: null, priority: null }),
        item({ id: "backlog", state: "s-backlog" }),
        item({
          id: "old",
          state: "s-done",
          archived_at: "2026-02-01T00:00:00Z",
        }),
      ],
    });
    expect(result.tasks.map((task) => task.key)).toEqual([
      "todo-a",
      "todo-b",
      "done",
      "old",
      "stateless",
      "backlog",
    ]);
    expect(result.tasks[0]).toEqual({
      key: "todo-a",
      number: 12,
      columnKey: "s-todo",
      title: "Write copy",
      description: "## Plan\n\n- draft",
      priority: "high",
      startDate: "2026-01-05T00:00:00.000Z",
      dueDate: "2026-01-09T00:00:00.000Z",
      dueDateTimeZone: "UTC",
      createdAt: "2026-01-01T10:00:00.000Z",
      assignees: [],
      labelKeys: [],
      comments: [],
    });
    const byKey = (key: string) =>
      result.tasks.find((task) => task.key === key);
    expect(byKey("backlog")?.columnKey).toBeNull();
    expect(byKey("done")?.number).toBeUndefined();
    expect(byKey("done")?.priority).toBe("low");
    expect(byKey("todo-b")?.priority).toBe("no-priority");
    expect(byKey("stateless")?.priority).toBe("no-priority");
    expect(byKey("old")?.archived).toBe(true);
    expect(byKey("stateless")?.columnKey).toBeNull();
  });
});
