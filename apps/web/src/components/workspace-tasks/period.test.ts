import { describe, expect, it } from "vite-plus/test";
import { matchesPeriod, parsePeriod } from "./period";

const now = new Date(2026, 11, 30, 12);
const noon = (month: number, date: number) =>
  new Date(2026, month, date, 12).toISOString();

describe("matchesPeriod", () => {
  it("matches today and the week across a month end", () => {
    expect(matchesPeriod(noon(11, 30), false, "today", { now })).toBe(true);
    expect(matchesPeriod(noon(11, 29), false, "today", { now })).toBe(false);
    expect(matchesPeriod(noon(12, 3), false, "week", { now })).toBe(true);
    expect(matchesPeriod(noon(12, 3), false, "month", { now })).toBe(false);
  });

  it("counts only open past tasks as overdue", () => {
    expect(matchesPeriod(noon(11, 1), false, "overdue", { now })).toBe(true);
    expect(matchesPeriod(noon(11, 1), true, "overdue", { now })).toBe(false);
    expect(matchesPeriod(noon(11, 30), false, "overdue", { now })).toBe(false);
  });

  it("leaves undated tasks to the all period", () => {
    expect(matchesPeriod(null, false, "all", { now })).toBe(true);
    expect(matchesPeriod(null, false, "week", { now })).toBe(false);
    expect(parsePeriod("nonsense")).toBe("all");
  });
});
