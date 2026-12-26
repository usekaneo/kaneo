import { describe, expect, it } from "vite-plus/test";
import { getDueDateStatus, isTaskCompleted } from "./due-date-status";

const today = new Date(2026, 9, 14, 0, 1).getTime();
const yesterday = new Date(2026, 9, 13, 23, 59).toISOString();

it("counts local days across midnight and the three-day warning window", () => {
  const dayThree = new Date(2026, 9, 17, 23, 59).toISOString();
  expect(getDueDateStatus(yesterday, false, today)).toBe("overdue");
  expect(getDueDateStatus(dayThree, false, today)).toBe("due-soon");
  expect(getDueDateStatus("2026-10-18", false, today)).toBe("far-future");
  expect(getDueDateStatus(null)).toBe("no-due-date");
});

describe("isTaskCompleted", () => {
  const columns = [
    { slug: "to-do", isFinal: false },
    { slug: "shipped", isFinal: true },
  ];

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

  it("only assumes done is final before columns load", () => {
    expect(isTaskCompleted("done")).toBe(true);
    expect(isTaskCompleted("done", [{ slug: "done", isFinal: false }])).toBe(
      false,
    );
  });

  // The public views hold the column, so they must not take the slug path: a
  // project whose final column is named anything else warned on finished tasks.
  it("resolves a final column that is not named done", () => {
    expect(
      getDueDateStatus(yesterday, isTaskCompleted("shipped", columns), today),
    ).toBe("far-future");
    expect(getDueDateStatus(yesterday, isTaskCompleted("shipped"), today)).toBe(
      "overdue",
    );
  });
});
