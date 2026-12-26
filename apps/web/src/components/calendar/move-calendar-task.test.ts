import { differenceInCalendarDays, parseISO } from "date-fns";
import { describe, expect, it } from "vite-plus/test";
import { moveCalendarTask } from "./move-calendar-task";

describe("moveCalendarTask", () => {
  it("preserves elapsed time when moving out of a repeated hour", () => {
    const task = {
      startDate: "2026-11-01T05:45:00.000Z",
      dueDate: "2026-11-01T06:15:00.000Z",
      dueDateTimeZone: "America/New_York",
    };
    expect(
      moveCalendarTask(task, new Date(2026, 10, 1), new Date(2026, 10, 2)),
    ).toEqual({
      startDate: new Date(2026, 10, 2, 1, 45).toISOString(),
      dueDate: new Date(2026, 10, 2, 2, 15).toISOString(),
      dueDateTimeZone: Intl.DateTimeFormat().resolvedOptions().timeZone,
    });
  });

  it("moves both Los Angeles times together when UTC has already rolled over", () => {
    const task = {
      startDate: "2026-04-08T00:00:00.000Z",
      dueDate: "2026-04-08T01:00:00.000Z",
      dueDateTimeZone: "America/Los_Angeles",
    };
    expect(
      moveCalendarTask(task, new Date(2026, 3, 7), new Date(2026, 3, 8)),
    ).toEqual({
      startDate: new Date(2026, 3, 8, 17).toISOString(),
      dueDate: new Date(2026, 3, 8, 18).toISOString(),
      dueDateTimeZone: Intl.DateTimeFormat().resolvedOptions().timeZone,
    });
  });

  it("keeps the dates and clocks of a multi-day range on a cross-zone drag", () => {
    const task = {
      startDate: "2026-04-04T17:00:00.000Z",
      dueDate: "2026-04-06T17:00:00.000Z",
      dueDateTimeZone: "Asia/Bangkok",
    };
    expect(
      moveCalendarTask(task, new Date(2026, 3, 6), new Date(2026, 3, 7)),
    ).toEqual({
      startDate: new Date(2026, 3, 6).toISOString(),
      dueDate: new Date(2026, 3, 8).toISOString(),
      dueDateTimeZone: Intl.DateTimeFormat().resolvedOptions().timeZone,
    });
  });

  it("moves a due-only task without sending a start date", () => {
    const due = new Date(2026, 10, 16, 14, 30);
    const task = { startDate: null, dueDate: due.toISOString() };
    expect(moveCalendarTask(task, due, new Date(2026, 10, 19))).toEqual({
      dueDate: new Date(2026, 10, 19, 14, 30).toISOString(),
    });
  });

  it("moves an all-day task from the displayed day into the current zone", () => {
    const task = {
      startDate: null,
      dueDate: "2026-04-05T17:00:00.000Z",
      dueDateTimeZone: "Asia/Bangkok",
    };
    expect(
      moveCalendarTask(task, new Date(2026, 3, 6), new Date(2026, 3, 8)),
    ).toEqual({
      dueDate: new Date(2026, 3, 8).toISOString(),
      dueDateTimeZone: Intl.DateTimeFormat().resolvedOptions().timeZone,
    });
  });

  it("keeps the time of a same-day task clamped to its start", () => {
    const start = new Date(2026, 3, 6, 13, 30);
    const zone = Intl.DateTimeFormat().resolvedOptions().timeZone;
    const task = {
      startDate: start.toISOString(),
      dueDate: start.toISOString(),
      dueDateTimeZone: zone,
    };
    const moved = new Date(2026, 3, 8, 13, 30).toISOString();
    expect(moveCalendarTask(task, start, new Date(2026, 3, 8))).toEqual({
      startDate: moved,
      dueDate: moved,
      dueDateTimeZone: zone,
    });
  });

  it("moves a start-only task without sending a due date", () => {
    expect(
      moveCalendarTask(
        { startDate: "2026-11-16", dueDate: null },
        new Date(2026, 10, 16),
        new Date(2026, 10, 22),
      ),
    ).toEqual({ startDate: new Date(2026, 10, 22).toISOString() });
  });

  it("moves the grabbed day to the target and keeps the range across months", () => {
    expect(
      moveCalendarTask(
        { startDate: "2026-11-29", dueDate: "2026-12-02" },
        new Date(2026, 11, 1),
        new Date(2026, 11, 5),
      ),
    ).toEqual({
      startDate: new Date(2026, 11, 3).toISOString(),
      dueDate: new Date(2026, 11, 6).toISOString(),
      dueDateTimeZone: Intl.DateTimeFormat().resolvedOptions().timeZone,
    });
  });

  it("preserves local times and calendar duration across daylight saving", () => {
    const result = moveCalendarTask(
      {
        startDate: new Date(2026, 2, 6, 9, 20, 15, 123).toISOString(),
        dueDate: new Date(2026, 2, 7, 16, 45, 30, 456).toISOString(),
      },
      new Date(2026, 2, 7),
      new Date(2026, 2, 9),
    );
    expect(result).toEqual({
      startDate: new Date(2026, 2, 8, 9, 20, 15, 123).toISOString(),
      dueDate: new Date(2026, 2, 9, 16, 45, 30, 456).toISOString(),
    });
    expect(
      differenceInCalendarDays(
        parseISO(result!.dueDate!),
        parseISO(result!.startDate!),
      ),
    ).toBe(1);
  });

  it("ignores invalid or same-day drops", () => {
    const task = { startDate: "2026-11-14", dueDate: "2026-11-16" };
    const grabbedDay = new Date(2026, 10, 16);
    expect(moveCalendarTask(task, grabbedDay, grabbedDay)).toBeNull();
    expect(moveCalendarTask(task, grabbedDay, new Date(Number.NaN))).toBeNull();
  });

  it.each([[0], [45]])(
    "keeps a valid range ordered across a spring-forward gap (due minute %i)",
    (dueMinute) => {
      const start = new Date(2026, 2, 7, 2, 45);
      const due = new Date(2026, 2, 7, 3, dueMinute);
      const target = new Date(2026, 2, 8);
      const movedStart = new Date(2026, 2, 8, 2, 45);
      const movedDue = new Date(2026, 2, 8, 3, dueMinute);
      const expectedDue =
        movedStart >= movedDue
          ? new Date(movedStart.getTime() + due.getTime() - start.getTime())
          : movedDue;
      expect(
        moveCalendarTask(
          { startDate: start.toISOString(), dueDate: due.toISOString() },
          start,
          target,
        ),
      ).toEqual({
        startDate: movedStart.toISOString(),
        dueDate: expectedDue.toISOString(),
      });
    },
  );
});
