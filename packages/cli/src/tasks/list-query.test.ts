import { Result } from "effect";
import { describe, expect, it } from "vite-plus/test";
import type { BoardTask } from "../api/schemas.js";
import {
  checkDueWindow,
  dueBound,
  filterTasks,
  needsClientFilter,
  sortTasks,
  toTaskSort,
} from "./list-query.js";

function task(overrides: Partial<BoardTask> & { readonly id: string }) {
  return {
    title: overrides.id,
    number: 1,
    status: "to-do",
    priority: "no-priority",
    startDate: null,
    dueDate: null,
    createdAt: "2026-10-01T10:00:00.000Z",
    assigneeId: null,
    assigneeName: null,
    projectId: "p1",
    ...overrides,
  } satisfies BoardTask;
}

const columns = [
  { slug: "to-do", name: "To Do", isFinal: false },
  { slug: "done", name: "Done", isFinal: true },
];

describe("toTaskSort", () => {
  it("maps the flag names to the API sort fields", () => {
    expect(Result.getOrThrow(toTaskSort("due", undefined))).toEqual({
      sortBy: "dueDate",
      sortOrder: "asc",
    });
    expect(Result.getOrThrow(toTaskSort("created", "asc"))).toEqual({
      sortBy: "createdAt",
      sortOrder: "asc",
    });
  });

  it("puts urgent and newest first unless an order is given", () => {
    expect(Result.getOrThrow(toTaskSort("priority", undefined))).toEqual({
      sortBy: "priority",
      sortOrder: "desc",
    });
    expect(Result.getOrThrow(toTaskSort("created", undefined))?.sortOrder).toBe(
      "desc",
    );
  });

  it("refuses --order without --sort", () => {
    const result = toTaskSort(undefined, "desc");
    expect(Result.isFailure(result)).toBe(true);
  });
});

describe("dueBound", () => {
  const now = new Date(2026, 9, 8, 15, 0, 0);

  it("rejects a window that ends before it starts", () => {
    const after = Result.getOrThrow(dueBound("2026-10-12", now, "after"));
    const before = Result.getOrThrow(dueBound("2026-10-10", now, "before"));
    expect(Result.isFailure(checkDueWindow(after, before))).toBe(true);
    expect(Result.isSuccess(checkDueWindow(before, before))).toBe(true);
  });
});

describe("client filters", () => {
  const bug = { id: "l1", name: "Bug", color: "#f00" };
  const ui = { id: "l2", name: "UI", color: "#00f" };

  it("requires every label and excludes final columns with --open", () => {
    const tasks = [
      task({ id: "a", status: "to-do", labels: [bug, ui] }),
      task({ id: "b", status: "done", labels: [bug, ui] }),
      task({ id: "c", status: "to-do" }),
      task({ id: "d", status: "to-do", labels: [bug] }),
    ];
    expect(
      filterTasks(tasks, columns, { labels: ["bug", "ui"], open: true }).map(
        (item) => item.id,
      ),
    ).toEqual(["a"]);
    expect(
      filterTasks(tasks, columns, { labels: [], open: true }).map(
        (item) => item.id,
      ),
    ).toEqual(["a", "c", "d"]);
  });

  it("only loads the whole board when a client filter is set", () => {
    expect(needsClientFilter({ labels: [], open: false })).toBe(false);
    expect(needsClientFilter({ labels: ["bug"], open: false })).toBe(true);
    expect(needsClientFilter({ labels: [], open: true })).toBe(true);
  });
});

describe("sortTasks", () => {
  it("orders calendar picks by local midnight and legacy timestamps by instant", () => {
    const instant = "2026-10-07T10:00:00.000Z";
    const tasks = [
      task({
        id: "a",
        dueDate: instant,
        dueDateTimeZone: "Pacific/Kiritimati",
      }),
      task({ id: "b", dueDate: instant, dueDateTimeZone: "Pacific/Honolulu" }),
      task({ id: "c", dueDate: new Date(2026, 9, 8, 1).toISOString() }),
      task({ id: "d", dueDate: new Date(2026, 9, 7, 23).toISOString() }),
    ];
    expect(
      sortTasks(tasks, { sortBy: "dueDate", sortOrder: "asc" }).map(
        ({ id }) => id,
      ),
    ).toEqual(["b", "d", "a", "c"]);
  });

  it("orders by priority rank and breaks ties between unknown and unset by ID", () => {
    const tasks = [
      task({ id: "e", priority: "low" }),
      task({ id: "b", priority: "urgent" }),
      task({ id: "c", priority: "no-priority" }),
      task({ id: "a", priority: "constructor" }),
      task({ id: "d", priority: "high" }),
    ];
    expect(
      sortTasks(tasks, { sortBy: "priority", sortOrder: "desc" }).map(
        (item) => item.id,
      ),
    ).toEqual(["b", "d", "e", "a", "c"]);
  });

  it("puts tasks without a due date last when ascending, like the API", () => {
    const tasks = [
      task({ id: "a" }),
      task({ id: "b", dueDate: "2026-10-12T12:00:00.000Z" }),
      task({ id: "c", dueDate: "2026-10-09T12:00:00.000Z" }),
    ];
    expect(
      sortTasks(tasks, { sortBy: "dueDate", sortOrder: "asc" }).map(
        (item) => item.id,
      ),
    ).toEqual(["c", "b", "a"]);
    expect(
      sortTasks(tasks, { sortBy: "dueDate", sortOrder: "desc" }).map(
        (item) => item.id,
      ),
    ).toEqual(["a", "b", "c"]);
  });
});
