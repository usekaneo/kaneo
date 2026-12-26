import { expect, it } from "vite-plus/test";
import { reminderWindows } from "./reminder-windows";

it("includes both overdue deadlines when a 23-hour day fits in the catch-up interval", () => {
  const zone = "America/New_York";
  const deadlines = reminderWindows(new Date("2026-03-09T05:00:00Z"), [
    { zone, minutes: 0 },
  ]);
  expect(
    deadlines[`${zone}:0`]?.map(({ start, end }) => [
      start.toISOString(),
      end.toISOString(),
    ]),
  ).toEqual([
    ["2026-03-08T05:00:00.000Z", "2026-03-09T04:00:00.000Z"],
    ["2026-03-07T05:00:00.000Z", "2026-03-08T05:00:00.000Z"],
  ]);
});

it("excludes expired tasks and handles a lead spanning the fall-back change", () => {
  const zone = "America/New_York";
  const now = new Date("2026-11-02T05:00:00Z");
  expect(reminderWindows(now, [{ zone, minutes: 60 }])).toEqual({});
  expect(
    reminderWindows(new Date("2026-10-03T05:00:00Z"), [
      { zone, minutes: 43200 },
    ])[`${zone}:43200`],
  ).toEqual([{ start: new Date("2026-11-01T04:00:00Z"), end: now }]);
});
