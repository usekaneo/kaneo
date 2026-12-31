import { Result } from "effect";
import { describe, expect, it } from "vite-plus/test";
import { checkDateRange } from "./date-range.js";

const at = (day: number, hour: number) =>
  new Date(2026, 9, day, hour).toISOString();

describe("checkDateRange", () => {
  it("accepts missing dates", () => {
    expect(Result.isSuccess(checkDateRange(null, null))).toBe(true);
    expect(Result.isSuccess(checkDateRange(at(9, 12), undefined))).toBe(true);
    expect(Result.isSuccess(checkDateRange(undefined, at(9, 12)))).toBe(true);
  });

  it("accepts a start at or before the deadline", () => {
    expect(Result.isSuccess(checkDateRange(at(8, 12), at(9, 12)))).toBe(true);
    expect(Result.isSuccess(checkDateRange(at(9, 12), at(9, 12)))).toBe(true);
    expect(Result.isSuccess(checkDateRange(at(9, 1), at(9, 23)))).toBe(true);
  });

  it("uses the stored zone to decide when a calendar day ends", () => {
    const due = "2026-03-01T10:00:00Z";
    const zone = "Pacific/Honolulu";
    expect(
      Result.isSuccess(checkDateRange("2026-03-02T09:59:59Z", due, zone)),
    ).toBe(true);
    expect(
      Result.isFailure(checkDateRange("2026-03-02T10:00:00Z", due, zone)),
    ).toBe(true);
  });

  it.each([
    [10, 0, 9, 23],
    [9, 23, 9, 1],
  ])(
    "rejects a start after the deadline (%i at %i, due %i at %i)",
    (day, hour, dueDay, dueHour) => {
      const result = checkDateRange(at(day, hour), at(dueDay, dueHour));
      expect(Result.isFailure(result) && result.failure.message).toBe(
        "The start date is after the due date.",
      );
    },
  );
});
