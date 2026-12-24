import { describe, expect, it } from "vite-plus/test";
import { listTasksQuery } from "./schema";

describe("listTasksQuery due date filters", () => {
  it.each(["2026-12-23", "2026-12-23T10:30:00Z", "2026-12-23T10:30:00+02:00"])(
    "accepts valid date %s for dueBefore and dueAfter",
    (value) => {
      expect(
        listTasksQuery.safeParse({ dueBefore: value, dueAfter: value }).success,
      ).toBe(true);
    },
  );

  it.each(["2026-2-3", "2026-12-23 10:30:00"])(
    "keeps accepting the parseable date %s",
    (value) => {
      expect(
        listTasksQuery.safeParse({ dueBefore: value, dueAfter: value }).success,
      ).toBe(true);
    },
  );

  it("allows omitting dueBefore and dueAfter", () => {
    expect(listTasksQuery.safeParse({}).success).toBe(true);
  });

  it.each([
    "",
    "   ",
    "not-a-date",
    "2026-02-31",
    "2026-2-31",
    "2026-13-01",
    "2026-12-23T25:00:00Z",
    "2026-12-23foo",
  ])("rejects invalid date %s for dueBefore and dueAfter", (value) => {
    expect(listTasksQuery.safeParse({ dueBefore: value }).success).toBe(false);
    expect(listTasksQuery.safeParse({ dueAfter: value }).success).toBe(false);
  });
});
