import { TZDate } from "@date-fns/tz";
import { addDays } from "date-fns";
import { describe, expect, it } from "vite-plus/test";
import {
  buildMonthWeeks,
  DAYS_PER_WEEK,
  packWeekLanes,
  type WeekStartsOn,
} from "./month-grid-model";

/** Local-time dates keep the assertions independent of the runner timezone. */
function day(year: number, monthIndex: number, dayOfMonth: number) {
  return new Date(year, monthIndex, dayOfMonth);
}

function scheduled(id: string, start: Date, end: Date) {
  return { id, scheduleStart: start, scheduleEnd: end };
}

// Saturday 2026-08-01 through Monday 2026-08-31.
const AUGUST_2026 = day(2026, 7, 1);

describe("buildMonthWeeks", () => {
  it("returns whole weeks that start on the preferred weekday", () => {
    for (const weekStartsOn of [0, 1, 6] as WeekStartsOn[]) {
      const weeks = buildMonthWeeks(AUGUST_2026, weekStartsOn);

      expect(weeks.length).toBeGreaterThanOrEqual(5);
      for (const week of weeks) {
        expect(week).toHaveLength(DAYS_PER_WEEK);
        expect(week[0].getDay()).toBe(weekStartsOn);
      }
    }
  });

  it("includes the full month padded to Monday and Sunday", () => {
    const days = buildMonthWeeks(AUGUST_2026, 1).flat();
    expect(days).toHaveLength(42);
    expect(days[0]).toEqual(day(2026, 6, 27));
    expect(days.at(-1)).toEqual(day(2026, 8, 6));
    expect(days.filter((date) => date.getMonth() === 7)).toHaveLength(31);
  });
});

describe("packWeekLanes", () => {
  // Sunday 2026-08-02 through Saturday 2026-08-08.
  const week = Array.from({ length: DAYS_PER_WEEK }, (_, index) =>
    day(2026, 7, 2 + index),
  );

  it("reuses a lane when a one-day task follows a two-day task", () => {
    const { segments } = packWeekLanes(
      week,
      [scheduled("a", week[0], week[1]), scheduled("b", week[2], week[2])],
      3,
    );
    expect(segments).toMatchObject([
      { lane: 0, columnStart: 1, columnEnd: 3 },
      { lane: 0, columnStart: 3, columnEnd: 4 },
    ]);
  });

  it("stacks overlapping tasks, breaking equal start and span ties by ID", () => {
    const { segments } = packWeekLanes(
      week,
      [
        scheduled("b", week[0], week[3]),
        scheduled("a", week[0], week[3]),
        scheduled("c", week[1], week[4]),
      ],
      3,
    );
    expect(segments.map(({ task, lane }) => [task.id, lane])).toEqual([
      ["a", 0],
      ["b", 1],
      ["c", 2],
    ]);
  });

  it("clips a task that starts before the week and flags the continuation", () => {
    const task = scheduled("a", day(2026, 6, 31), day(2026, 7, 4));
    const { segments } = packWeekLanes(week, [task], 3);

    expect(segments[0].columnStart).toBe(1);
    expect(segments[0].columnEnd).toBe(4);
    expect(segments[0].continuesBefore).toBe(true);
    expect(segments[0].continuesAfter).toBe(false);
  });

  it("clips a task that runs past the week and flags the continuation", () => {
    const task = scheduled("a", day(2026, 7, 6), day(2026, 7, 12));
    const { segments } = packWeekLanes(week, [task], 3);

    expect(segments[0].columnStart).toBe(5);
    expect(segments[0].columnEnd).toBe(8);
    expect(segments[0].continuesBefore).toBe(false);
    expect(segments[0].continuesAfter).toBe(true);
  });

  it("flags both sides for a task spanning the whole week", () => {
    const task = scheduled("a", day(2026, 7, 1), day(2026, 7, 20));
    const { segments, tasksByDay } = packWeekLanes(week, [task], 3);
    for (const tasks of tasksByDay) expect(tasks).toEqual([task]);

    expect(segments[0].columnStart).toBe(1);
    expect(segments[0].columnEnd).toBe(8);
    expect(segments[0].continuesBefore).toBe(true);
    expect(segments[0].continuesAfter).toBe(true);
  });

  it.each([
    new TZDate(2026, 2, 2, "America/New_York"),
    new TZDate(2026, 9, 26, "America/New_York"),
  ])("clips at local midnight in the DST week starting %s", (start) => {
    const days = Array.from({ length: DAYS_PER_WEEK }, (_, i) =>
      addDays(start, i),
    );
    const late = addDays(start, 6);
    late.setHours(23, 59, 59);
    const midnight = addDays(start, 7);
    const { segments } = packWeekLanes(
      days,
      [scheduled("next", midnight, midnight), scheduled("late", late, late)],
      1,
    );
    expect(segments).toMatchObject([
      {
        task: { id: "late" },
        columnStart: 7,
        columnEnd: 8,
        continuesAfter: false,
      },
    ]);
  });

  it("excludes tasks that do not touch the week", () => {
    const tasks = [
      scheduled("before", day(2026, 6, 20), day(2026, 6, 25)),
      scheduled("after", day(2026, 7, 15), day(2026, 7, 18)),
    ];
    const { segments, hiddenCountByDay, tasksByDay } = packWeekLanes(
      week,
      tasks,
      3,
    );

    expect(segments).toEqual([]);
    expect(hiddenCountByDay).toEqual(new Array(DAYS_PER_WEEK).fill(0));
    expect(tasksByDay.every((entry) => entry.length === 0)).toBe(true);
  });

  it("does not clip a task that starts exactly on the first day of the week", () => {
    // Regression: a bar starting on the week's own first column must keep its
    // left cap, otherwise it reads as continuing from the previous week.
    for (const weekStartsOn of [0, 1, 6] as WeekStartsOn[]) {
      const weeks = buildMonthWeeks(AUGUST_2026, weekStartsOn);
      const targetWeek = weeks.find((candidate) =>
        candidate.some((entry) => entry.getDate() === 10),
      );
      if (!targetWeek) throw new Error("expected a week containing Aug 10");

      const firstDay = targetWeek[0];
      const task = scheduled("p2-3", firstDay, addDays(firstDay, 4));
      const { segments } = packWeekLanes(targetWeek, [task], 3);

      expect(segments[0].continuesBefore).toBe(false);
      expect(segments[0].columnStart).toBe(1);
    }
  });

  it("lists every task overlapping each day, hidden ones included", () => {
    const tasks = [
      scheduled("a", day(2026, 7, 2), day(2026, 7, 3)),
      scheduled("b", day(2026, 7, 3), day(2026, 7, 4)),
      scheduled("c", day(2026, 7, 3), day(2026, 7, 3)),
    ];
    const { segments, tasksByDay, hiddenCountByDay } = packWeekLanes(
      week,
      tasks,
      1,
    );
    expect(segments.map(({ task }) => task.id)).toEqual(["a"]);

    expect(tasksByDay[0].map((entry) => entry.id)).toEqual(["a"]);
    expect(tasksByDay[1].map((entry) => entry.id)).toEqual(["a", "b", "c"]);
    expect(tasksByDay[2].map((entry) => entry.id)).toEqual(["b"]);
    expect(tasksByDay[3]).toEqual([]);
    expect(hiddenCountByDay).toEqual([0, 2, 1, 0, 0, 0, 0]);
  });

  it("reuses the first free lane even while an overflow task spans that day", () => {
    const tasks = [
      scheduled("first", week[0], week[1]),
      scheduled("second", week[0], week[0]),
      scheduled("long", week[1], week[3]),
      scheduled("overflow", week[1], week[2]),
      scheduled("later", week[2], week[2]),
    ];
    const all = packWeekLanes(week, tasks, Infinity);
    const capped = packWeekLanes(week, tasks, 2);

    expect(all.segments.map(({ task, lane }) => [task.id, lane])).toEqual([
      ["first", 0],
      ["second", 1],
      ["long", 1],
      ["overflow", 2],
      ["later", 0],
    ]);
    expect(capped.segments).toEqual(
      all.segments.filter(({ lane }) => lane < 2),
    );
    expect(capped.hiddenCountByDay).toEqual([0, 1, 1, 0, 0, 0, 0]);
    expect(capped.tasksByDay).toEqual(all.tasksByDay);
    expect(capped.tasksByDay[2].map(({ id }) => id)).toEqual([
      "long",
      "overflow",
      "later",
    ]);
  });
});
