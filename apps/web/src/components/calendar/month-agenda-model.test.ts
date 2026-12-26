import { expect, it } from "vite-plus/test";
import { buildMonthAgenda } from "./month-agenda-model";

const task = (id: string, start: string, end: string) => ({
  id,
  scheduleStart: new Date(start),
  scheduleEnd: new Date(end),
});

it("lists only scheduled days in order, clipping ranges to the month", () => {
  const agenda = buildMonthAgenda(new Date(2026, 9, 1), [
    task("later", "2026-10-12T00:00:00", "2026-10-12T00:00:00"),
    task("edge", "2026-09-29T00:00:00", "2026-10-03T00:00:00"),
  ]);

  expect(agenda.map(({ day }) => day.getDate())).toEqual([1, 2, 3, 12]);
  expect(agenda.map(({ tasks }) => tasks[0].id)).toEqual([
    "edge",
    "edge",
    "edge",
    "later",
  ]);
});
