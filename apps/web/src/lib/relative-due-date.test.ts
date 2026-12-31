import { describe, expect, it } from "vite-plus/test";
import { getRelativeDueDate } from "./relative-due-date";

const now = new Date(2026, 9, 14, 9, 30);

describe("getRelativeDueDate", () => {
  it("counts calendar days, not 24 hour blocks", () => {
    expect(getRelativeDueDate(new Date(2026, 9, 13, 23, 59), now)).toEqual({
      kind: "overdue",
      days: 1,
      weeks: 0,
    });
    expect(getRelativeDueDate(new Date(2026, 9, 15, 0, 1), now)).toEqual({
      kind: "tomorrow",
    });
  });

  it("switches from a relative day to a dated deadline after six days", () => {
    const december = new Date(2026, 11, 25);
    expect(getRelativeDueDate(new Date(2026, 11, 31), december)).toEqual({
      kind: "soon",
      days: 6,
    });
    expect(getRelativeDueDate(new Date(2027, 0, 1), december)).toEqual({
      kind: "date",
      sameYear: false,
    });
  });

  it("rounds overdue weeks down", () => {
    expect(getRelativeDueDate(new Date(2026, 8, 24), now)).toEqual({
      kind: "overdue",
      days: 20,
      weeks: 2,
    });
  });
});
