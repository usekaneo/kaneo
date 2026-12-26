import { describe, expect, it } from "vite-plus/test";
import { listTasksQuery } from "./schema";

describe("listTasksQuery due date filters", () => {
  it("accepts a calendar day and offset timestamp", () => {
    expect(
      listTasksQuery.safeParse({
        dueAfter: "2026-12-23",
        dueBefore: "2026-12-23T10:30:00+02:00",
      }).success,
    ).toBe(true);
  });

  it("accepts older clients' parseable dates", () => {
    expect(
      listTasksQuery.safeParse({
        dueAfter: "2026-2-3",
        dueBefore: "2026-12-23 10:30:00",
      }).success,
    ).toBe(true);
  });

  it.each([
    "   ",
    "2026-02-31",
    "2026-2-31",
    "2026-12-23T25:00:00Z",
    "2026-12-23foo",
  ])("rejects invalid date %s for dueBefore and dueAfter", (value) => {
    expect(listTasksQuery.safeParse({ dueBefore: value }).success).toBe(false);
    expect(listTasksQuery.safeParse({ dueAfter: value }).success).toBe(false);
  });
});
