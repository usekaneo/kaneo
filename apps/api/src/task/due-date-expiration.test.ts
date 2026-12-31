import { afterEach, expect, it, vi } from "vite-plus/test";
import { dueDateExpiration } from "./due-date-expiration";
import { parseDueDate } from "./parse-due-date";

afterEach(() => vi.unstubAllEnvs());

it.each(["America/Los_Angeles", "Asia/Bangkok"])(
  "finds the first instant of the next day on a %s server",
  (host) => {
    vi.stubEnv("TZ", host);
    expect(new Intl.DateTimeFormat().resolvedOptions().timeZone).toBe(host);
    // The next day in Nuuk skips 23:00. Advancing at that hour first would skip a day.
    expect(
      dueDateExpiration(new Date("2026-03-28T01:00:00Z"), "America/Nuuk"),
    ).toEqual(new Date("2026-03-28T02:00:00Z"));
    // Havana repeats midnight. Use the first occurrence for both parsing and expiration.
    const midnight = new Date("2026-11-01T04:00:00Z");
    expect(parseDueDate("2026-11-01", "America/Havana").dueDate).toEqual(
      midnight,
    );
    expect(
      dueDateExpiration(new Date("2026-10-31T12:00:00Z"), "America/Havana"),
    ).toEqual(midnight);
    // Santiago jumps directly from 23:59 to 01:00.
    expect(parseDueDate("2026-09-06", "America/Santiago").dueDate).toEqual(
      new Date("2026-09-06T04:00:00Z"),
    );
    expect(
      dueDateExpiration(new Date("2026-09-06T04:00:00Z"), "America/Santiago"),
    ).toEqual(new Date("2026-09-07T03:00:00Z"));
  },
);
