import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import {
  formatDate,
  formatDateMedium,
  formatDateShort,
  formatDateTime,
  formatRelativeTime,
} from "./format";

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
});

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
    expect(formatDateShort(Number.NaN, "bad locale")).toBe("");
    expect(formatDateTime(new Date(Number.NaN))).toBe("");
    expect(formatRelativeTime(new Date(Number.NaN))).toBe("");
  });

  it("constructs each preset once for a batch of rows", () => {
    const dates = vi.spyOn(Intl, "DateTimeFormat");
    const relative = vi.spyOn(Intl, "RelativeTimeFormat");
    for (const value of [0, 60_000, 86_400_000]) {
      formatDateShort(value, "en-US");
      formatDateMedium(value, "en-US");
      formatDateTime(value, "en-US");
      formatRelativeTime(value, "en-US");
    }
    expect(dates).toHaveBeenCalledTimes(3);
    expect(relative).toHaveBeenCalledOnce();
  });

  it("uses the current locale and reference time for every label", () => {
    const date = "2026-10-14";
    expect(formatDateShort(date, "en-US")).toBe("Oct 14");
    expect(() => formatDateShort(date, "bad locale")).toThrow(RangeError);
    expect(formatDateShort(date, "en-GB")).toBe("14 Oct");
    expect(formatRelativeTime(0, "en-US", new Date(0))).toBe("now");
    expect(formatRelativeTime(0, "de-DE", new Date(0))).toBe("jetzt");
    expect(formatRelativeTime(0, "de-DE", new Date(86_400_000))).toBe(
      "gestern",
    );
  });

  it("picks up a local time zone change between batches", async () => {
    const instant = "2026-07-14T06:30:00Z";
    vi.stubEnv("TZ", "America/Denver");
    expect(formatDateShort(instant, "en-US")).toBe("Jul 14");
    expect(formatDateMedium(instant, "en-US")).toBe("Jul 14, 2026");
    expect(formatDateTime(instant, "en-US")).toContain("12:30");

    await Promise.resolve();
    vi.stubEnv("TZ", "America/Phoenix");
    expect(formatDateShort(instant, "en-US")).toBe("Jul 13");
    expect(formatDateMedium(instant, "en-US")).toBe("Jul 13, 2026");
    expect(formatDateTime(instant, "en-US")).toContain("11:30");
  });

  it("respects changed options and daylight saving time", () => {
    vi.stubEnv("TZ", "Europe/Berlin");
    const instant = "2026-03-29T01:00:00Z";
    expect(formatDateTime("2026-03-29T00:59:00Z", "en-GB")).toContain("01:59");
    expect(formatDateTime(instant, "en-GB")).toContain("03:00");

    const options: Intl.DateTimeFormatOptions = {
      timeZone: "UTC",
      timeStyle: "short",
      hourCycle: "h23",
    };
    expect(formatDate(instant, options, "en-US")).toBe("01:00");
    options.timeZone = "Europe/Berlin";
    expect(formatDate(instant, options, "en-US")).toBe("03:00");
  });
});
