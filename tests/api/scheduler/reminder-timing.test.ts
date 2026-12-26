import { describe, expect, it } from "vite-plus/test";
import { reminderMinutes } from "../../../apps/api/src/scheduler/reminder-timing";

describe("reminderMinutes", () => {
  const dueDate = new Date("2026-12-31T00:00:00Z");

  it.each([
    ["2026-12-30T10:00:00Z", null],
    ["2026-12-31T09:59:59.999Z", null],
    ["2026-12-31T10:00:00Z", 840],
    ["2026-12-31T23:59:59.999Z", 1],
    ["2027-01-01T00:00:00Z", null],
  ])("returns minutes remaining for a 14-hour lead at %s", (now, expected) => {
    expect(
      reminderMinutes({ dueDate, leadTimeMinutes: 840, now: new Date(now) }),
    ).toBe(expected);
  });

  it.each([
    ["2026-12-31T00:00:00Z", 1440],
    ["2026-12-31T00:00:00.001Z", null],
  ])("bounds catch-up to 24 hours at %s", (now, expected) => {
    expect(
      reminderMinutes({
        dueDate,
        leadTimeMinutes: 48 * 60,
        now: new Date(now),
      }),
    ).toBe(expected);
  });

  it.each([
    ["2026-12-31T23:59:59.999Z", null],
    ["2027-01-01T00:00:00Z", 0],
  ])("uses next midnight for a zero lead time at %s", (now, expected) => {
    expect(
      reminderMinutes({ dueDate, leadTimeMinutes: 0, now: new Date(now) }),
    ).toBe(expected);
  });
});
