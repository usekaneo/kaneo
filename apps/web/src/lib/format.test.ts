import { describe, expect, it } from "vite-plus/test";
import { formatDateMedium, formatRelativeTime } from "./format";

describe("date formatting", () => {
  it("keeps date-only values local and preserves timestamp offsets", () => {
    expect(formatDateMedium("2026-10-14", "en-US")).toBe("Oct 14, 2026");
    expect(formatDateMedium("2026-10-14T01:00:00+02:00", "en-US")).toBe(
      formatDateMedium(new Date("2026-10-13T23:00:00Z"), "en-US"),
    );
  });

  it("can render a row with an unusable timestamp", () => {
    expect(formatDateMedium("not a date")).toBe("");
    expect(formatDateMedium("2026-02-29")).toBe("");
    expect(formatRelativeTime(new Date(Number.NaN))).toBe("");
  });
});
