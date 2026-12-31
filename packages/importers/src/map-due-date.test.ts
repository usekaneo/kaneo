import { expect, it } from "vite-plus/test";
import { mapDueDate } from "./map-due-date.js";

it("keeps local days distinct from timestamps that happen to land at UTC midnight", () => {
  expect(mapDueDate(" 2026-03-08 ")).toEqual({
    dueDate: "2026-03-08T00:00:00.000Z",
    dueDateTimeZone: "UTC",
  });
  expect(mapDueDate("2026-03-08T01:00:00+01:00")).toEqual({
    dueDate: "2026-03-08T00:00:00.000Z",
  });
  expect(mapDueDate("2026-03-01T01:00:00+05:00")).toEqual({
    dueDate: "2026-02-28T20:00:00.000Z",
  });
  expect(mapDueDate("2026-03-08", "America/New_York")).toEqual({
    dueDate: "2026-03-08",
    dueDateTimeZone: "America/New_York",
  });
});

it("drops a zone with a missing or invalid date, including impossible calendar days", () => {
  for (const value of [
    undefined,
    null,
    "",
    "invalid",
    "2026-02-29",
    "2026-02-29T08:00:00Z",
    "2026-02-29T00:00:00+05:00",
  ]) {
    expect(mapDueDate(value, "America/New_York")).toEqual({});
  }
});
