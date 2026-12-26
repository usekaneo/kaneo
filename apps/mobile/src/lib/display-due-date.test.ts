import { expect, it } from "vite-plus/test";
import { displayDueDate } from "./display-due-date";

it.each([
  ["2026-04-05T17:00:00.000Z", "Asia/Bangkok", "2026-04-06"],
  ["2026-03-08T07:30:00.000Z", "America/Los_Angeles", "2026-03-07"],
  ["2026-03-09T07:30:00.000Z", "America/Los_Angeles", "2026-03-09"],
  ["2026-03-09", "America/Los_Angeles", "2026-03-09"],
])("shows the selected day for %s in %s", (dueDate, dueDateTimeZone, day) => {
  expect(displayDueDate({ dueDate, dueDateTimeZone })).toBe(day);
});

it.each([null, "Unknown/Zone"])(
  "keeps the timestamp if the zone is %s",
  (dueDateTimeZone) => {
    const dueDate = "2026-04-05T17:00:00.000Z";
    expect(displayDueDate({ dueDate, dueDateTimeZone })).toBe(dueDate);
  },
);
