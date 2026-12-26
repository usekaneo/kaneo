import { Result } from "effect";
import { describe, expect, it } from "vite-plus/test";
import { formatDuration, parseDuration } from "./duration.js";

const seconds = (input: string) => {
  const parsed = parseDuration(input);
  return Result.isSuccess(parsed) ? parsed.success : null;
};

describe("parseDuration", () => {
  it("reads hours, minutes and both", () => {
    expect(seconds("45m")).toBe(2700);
    expect(seconds("1H 30m")).toBe(5400);
  });

  it("reads decimal hours and clock times", () => {
    expect(seconds("1.5h")).toBe(5400);
    expect(seconds("1:30")).toBe(5400);
  });

  it("rejects input without a unit or with junk", () => {
    expect(seconds("90")).toBeNull();
    expect(seconds("1h30")).toBeNull();
    expect(seconds("1:75")).toBeNull();
    expect(seconds("-1h")).toBeNull();
  });

  it("rejects durations under a minute or over 31 days", () => {
    expect(seconds("0.001h")).toBeNull();
    expect(seconds("745h")).toBeNull();
    expect(seconds("744h")).toBe(744 * 3600);
  });
});

describe("formatDuration", () => {
  it("rounds down and marks sub-minute time", () => {
    expect(formatDuration(5159)).toBe("1h 25m");
    expect(formatDuration(0)).toBe("0m");
    expect(formatDuration(42)).toBe("<1m");
  });

  it("keeps long totals in hours", () => {
    expect(formatDuration(30 * 3600 + 60)).toBe("30h 1m");
  });
});
