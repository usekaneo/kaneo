import { differenceInCalendarDays, parseISO } from "date-fns";
import { describe, expect, it } from "vite-plus/test";
import { moveCalendarTask } from "./move-calendar-task";

describe("moveCalendarTask", () => {
  it("moves a due-only task without sending a start date", () => {
    const due = new Date(2026, 10, 16, 14, 30);
    const task = { startDate: null, dueDate: due.toISOString() };
    expect(moveCalendarTask(task, due, new Date(2026, 10, 19))).toEqual({
      dueDate: new Date(2026, 10, 19, 14, 30).toISOString(),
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
