import { afterEach, expect, it, vi } from "vite-plus/test";
import { fromWallTime, startOfCalendarDay, wallTime } from "./wall-time";

afterEach(() => vi.unstubAllEnvs());

it.each(["UTC", "Europe/Berlin", "America/Nuuk", "Australia/Lord_Howe"])(
  "does not apply the host clock change in %s",
  (host) => {
    vi.stubEnv("TZ", host);
    const zone = "America/Nuuk";
    const now = new Date("2026-03-29T00:59:59Z");
    const next = new Date("2026-03-29T01:00:00Z");
    expect(startOfCalendarDay(now, zone, 1)).toEqual(next);
    expect(startOfCalendarDay(next, zone)).toEqual(next);
    expect(wallTime(now, zone).toISOString()).toBe("2026-03-28T22:59:59.000Z");
    expect(wallTime(next, zone).toISOString()).toBe("2026-03-29T00:00:00.000Z");
  },
);

it("chooses the first midnight for expiry and the PostgreSQL one for sorting", () => {
  const day = new Date("2026-11-01");
  expect(fromWallTime(day, "America/Havana")).toEqual(
    new Date("2026-11-01T04:00:00Z"),
  );
  expect(fromWallTime(day, "America/Havana", "later")).toEqual(
    new Date("2026-11-01T05:00:00Z"),
  );
});

it("moves forward through a missing midnight for either overlap policy", () => {
  const day = new Date("2026-09-06");
  const first = new Date("2026-09-06T04:00:00Z");
  expect(fromWallTime(day, "America/Santiago")).toEqual(first);
  expect(fromWallTime(day, "America/Santiago", "later")).toEqual(first);
});
