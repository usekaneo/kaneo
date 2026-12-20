import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import { getDueDateStatus, isTaskCompleted } from "./due-date-status";

const YESTERDAY = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();
const TOMORROW = new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString();
const NEXT_MONTH = new Date(
  Date.now() + 30 * 24 * 60 * 60 * 1000,
).toISOString();

describe("getDueDateStatus", () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it("uses the local date even when midnight was only a minute ago", () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2026, 9, 14, 0, 1));
    expect(getDueDateStatus(new Date(2026, 9, 13, 23, 59).toISOString())).toBe(
      "overdue",
    );
    expect(getDueDateStatus(new Date(2026, 9, 17, 23, 59).toISOString())).toBe(
      "due-soon",
    );
    expect(getDueDateStatus("2026-10-18")).toBe("far-future");
    expect(getDueDateStatus("invalid")).toBe("no-due-date");
  });

  it("flags overdue and due-soon dates for open tasks", () => {
    expect(getDueDateStatus(YESTERDAY)).toBe("overdue");
    expect(getDueDateStatus(TOMORROW)).toBe("due-soon");
    expect(getDueDateStatus(NEXT_MONTH)).toBe("far-future");
    expect(getDueDateStatus(null)).toBe("no-due-date");
  });

  it("never warns about a completed task, however overdue", () => {
    expect(getDueDateStatus(YESTERDAY, true)).toBe("far-future");
    expect(getDueDateStatus(TOMORROW, true)).toBe("far-future");
  });
});

describe("isTaskCompleted", () => {
  const columns = [
    { slug: "to-do", isFinal: false },
    { slug: "shipped", isFinal: true },
  ];

  it("uses the column isFinal flag when columns are available", () => {
    expect(isTaskCompleted("shipped", columns)).toBe(true);
    expect(isTaskCompleted("to-do", columns)).toBe(false);
  });

  it("keeps the virtual archive neutral while the workflow is loaded", () => {
    expect(isTaskCompleted("archived", columns)).toBe(true);
  });

  it("ignores a previous final column when a task goes back to planning", () => {
    const final = { id: "last", slug: "shipped", isFinal: true };
    expect(isTaskCompleted("planned", [final], final.id)).toBe(false);
  });

  it("uses column IDs and the assigned-task fallback when slugs repeat", () => {
    const open = { id: "open", slug: "review", isFinal: false };
    const final = { id: "final", slug: "review", isFinal: true };
    expect(isTaskCompleted("review", [open, final], "final")).toBe(true);
    expect(isTaskCompleted("review", [final, open], "open")).toBe(false);
    expect(isTaskCompleted("review", [open, final])).toBe(true);
    const board = [
      { columnId: "final", slug: "review", isFinal: true },
      { columnId: "open", slug: "review", isFinal: false },
    ];
    expect(isTaskCompleted("review", board, "open")).toBe(false);
  });

  it("does not assume a column named done is final", () => {
    expect(isTaskCompleted("done", [{ slug: "done", isFinal: false }])).toBe(
      false,
    );
  });

  it("falls back to the slug when columns are not loaded", () => {
    expect(isTaskCompleted("done")).toBe(true);
    expect(isTaskCompleted("archived")).toBe(true);
    expect(isTaskCompleted("in-progress")).toBe(false);
    expect(isTaskCompleted("done", [])).toBe(true);
  });

  // The public views hold the column, so they must not take the slug path: a
  // project whose final column is named anything else warned on finished tasks.
  it("resolves a final column that is not named done", () => {
    const columns = [
      { slug: "in-progress", isFinal: false },
      { slug: "shipped", isFinal: true },
    ];

    expect(isTaskCompleted("shipped", columns)).toBe(true);
    expect(
      getDueDateStatus(YESTERDAY, isTaskCompleted("shipped", columns)),
    ).toBe("far-future");
    expect(getDueDateStatus(YESTERDAY, isTaskCompleted("shipped"))).toBe(
      "overdue",
    );
  });
});
