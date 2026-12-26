import { Result } from "effect";
import { describe, expect, it } from "vite-plus/test";
import { parseDateChange, parseDateInput } from "./parse-date.js";

const now = new Date(2026, 9, 7, 23, 45);
const noon = (year: number, month: number, day: number) =>
  new Date(year, month - 1, day, 12).toISOString();

const success = <A, E>(result: Result.Result<A, E>) =>
  Result.isSuccess(result) ? result.success : "failed";

describe("parseDateInput", () => {
  it("uses local noon for today and a zero-day offset", () => {
    expect(success(parseDateInput("today", now))).toBe(noon(2026, 10, 7));
    expect(success(parseDateInput("+0d", now))).toBe(noon(2026, 10, 7));
  });

  it("rolls relative days over month and year ends", () => {
    const newYearsEve = new Date(2026, 11, 31, 9);
    expect(success(parseDateInput(" Tomorrow ", newYearsEve))).toBe(
      noon(2027, 1, 1),
    );
    expect(success(parseDateChange("+30d", newYearsEve))).toBe(
      noon(2027, 1, 30),
    );
  });

  it("rejects normalized or malformed calendar days", () => {
    for (const input of ["2026-02-30", "0050-01-01", "2026-1-5", "3d"]) {
      expect(Result.isFailure(parseDateInput(input, now))).toBe(true);
    }
  });

  it("allows none only when editing a date", () => {
    expect(Result.isFailure(parseDateInput("none", now))).toBe(true);
    expect(success(parseDateChange(" NONE ", now))).toBeNull();
  });
});
