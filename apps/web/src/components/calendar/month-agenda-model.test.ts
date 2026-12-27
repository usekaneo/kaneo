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

it("keeps input order and includes both local days across midnight", () => {
  const agenda = buildMonthAgenda(new Date(2026, 2, 15), [
    task("late", "2026-03-31T23:59:59", "2026-04-02T12:00:00"),
    task("overnight", "2026-03-30T23:59:59", "2026-03-31T00:00:00"),
    task("next", "2026-04-01T00:00:00", "2026-04-01T12:00:00"),
    task("previous", "2026-02-28T07:00:00", "2026-02-28T23:59:59"),
  ]);

  expect(
    agenda.map(({ day, tasks }) => [day.getDate(), tasks.map(({ id }) => id)]),
  ).toEqual([
    [30, ["overnight"]],
    [31, ["late", "overnight"]],
  ]);
});
