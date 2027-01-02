import type { ImportedTask } from "@kaneo/importers";
import { describe, expect, it } from "vite-plus/test";
import { planImportTasks } from "./plan-import-tasks";

const now = new Date("2026-10-11T12:00:00.000Z");

function task(
  key: string,
  overrides: Partial<ImportedTask> = {},
): ImportedTask {
  return {
    key,
    columnKey: "todo",
    title: `Task ${key}`,
    description: "",
    priority: "medium",
    assignees: [],
    labelKeys: [],
    comments: [],
    ...overrides,
  };
}

function plan(tasks: ImportedTask[]) {
  let id = 0;
  return planImportTasks({
    tasks,
    columns: new Map([
      ["todo", { id: "col-todo", slug: "to-do" }],
      ["done", { id: "col-done", slug: "done" }],
    ]),
    fallbackColumn: { id: "col-todo", slug: "to-do" },
    numbers: tasks.map((_, i) => i + 1),
    now,
    newId: () => `task-${++id}`,
    assign: () => [],
  });
}

describe("planImportTasks", () => {
  it("positions missing columns in the fallback and virtual statuses separately", () => {
    const planned = plan([
      task("a"),
      task("b", { columnKey: "done" }),
      task("c", { columnKey: "gone" }),
      task("d", { columnKey: null }),
      task("e", { archived: true, columnKey: "done" }),
      task("f", { columnKey: null }),
    ]);

    expect(planned).toMatchObject([
      { columnId: "col-todo", position: 1 },
      { columnId: "col-done", position: 1 },
      { columnId: "col-todo", status: "to-do", position: 2 },
      { columnId: null, status: "planned", position: 1 },
      { columnId: null, status: "archived", position: 1 },
      { columnId: null, status: "planned", position: 2 },
    ]);
  });

  it("keeps leap days and falls back on invalid or out-of-range dates", () => {
    const [planned] = plan([
      task("a", {
        startDate: "2026-02-29T08:00:00Z",
        dueDate: "2024-02-29",
        createdAt: "-010000-01-01T00:00:00Z",
      }),
    ]);
    expect(planned).toMatchObject({
      startDate: null,
      dueDate: new Date("2024-02-29T00:00:00.000Z"),
      dueDateTimeZone: "UTC",
      createdAt: now,
    });
  });

  it("keeps known calendar zones only when the imported date is valid", () => {
    const dueDate = "2026-03-08T05:00:00.000Z";
    const dueDateTimeZone = "America/New_York";
    const tasks = plan([
      task("a", { dueDate, dueDateTimeZone }),
      task("b", { dueDate, dueDateTimeZone: "Not/AZone" }),
      task("c", { dueDate: "not-a-date", dueDateTimeZone }),
      task("d", { dueDateTimeZone }),
      task("e", { dueDate: "2026-03-08T00:00:00Z" }),
      task("f", { dueDate: "2026-03-08", dueDateTimeZone }),
      task("g", { dueDate: "2011-12-30", dueDateTimeZone: "Pacific/Apia" }),
      task("h", { dueDate: "-010000-01-01T00:00:00Z", dueDateTimeZone }),
    ]);
    expect(tasks).toMatchObject([
      { dueDate: new Date(dueDate), dueDateTimeZone },
      { dueDate: new Date(dueDate), dueDateTimeZone: null },
      { dueDate: null, dueDateTimeZone: null },
      { dueDate: null, dueDateTimeZone: null },
      { dueDate: new Date("2026-03-08"), dueDateTimeZone: null },
      { dueDate: new Date(dueDate), dueDateTimeZone },
      { dueDate: null, dueDateTimeZone: null },
      { dueDate: null, dueDateTimeZone: null },
    ]);
  });
});
