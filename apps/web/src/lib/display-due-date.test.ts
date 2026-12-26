import { expect, it } from "vite-plus/test";
import { displayDueDate } from "./display-due-date";

it.each([
  ["2026-03-08T07:30:00.000Z", "2026-03-07"],
  ["2026-03-09T07:30:00.000Z", "2026-03-09"],
])(
  "uses the selected day across a daylight saving transition at %s",
  (dueDate, day) => {
    expect(
      displayDueDate({ dueDate, dueDateTimeZone: "America/Los_Angeles" }),
    ).toBe(day);
  },
);

it.each([null, "Unknown/Zone"])(
  "preserves the timestamp when the zone is %s",
  (dueDateTimeZone) => {
    const dueDate = "2026-04-05T17:00:00.000Z";
    expect(displayDueDate({ dueDate, dueDateTimeZone })).toBe(dueDate);
  },
);

it("keeps a bare day, even when a zone would move midnight UTC to the preceding day", () => {
  expect(
    displayDueDate({
      dueDate: "2026-04-06",
      dueDateTimeZone: "America/New_York",
    }),
  ).toBe("2026-04-06");
});
