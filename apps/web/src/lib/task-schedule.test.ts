import { describe, expect, it } from "vite-plus/test";
import { toScheduledTask, toScheduledTasks } from "./task-schedule";

function task(id: string, startDate: string | null, dueDate: string | null) {
  return { id, startDate, dueDate };
}

describe("toScheduledTask", () => {
  it("does not turn a single Los Angeles day into an overnight task", () => {
    const before = {
      ...task("west", "2026-04-08T00:00:00.000Z", "2026-04-08T01:00:00.000Z"),
      dueDateTimeZone: "America/Los_Angeles",
      title: "Ship it",
    };
    expect(toScheduledTask(before)).toEqual({
      ...before,
      scheduleStart: new Date(2026, 3, 7),
      scheduleEnd: new Date(2026, 3, 7),
    });
  });

  it("uses the selected day for a due-only task without changing its timestamp", () => {
    const dated = {
      ...task("east", null, "2026-04-05T17:00:00.000Z"),
      dueDateTimeZone: "Asia/Bangkok",
    };
    expect(toScheduledTask(dated)).toMatchObject({
      dueDate: dated.dueDate,
      scheduleStart: new Date(2026, 3, 6),
      scheduleEnd: new Date(2026, 3, 6),
    });
  });

  it("swaps a reversed range instead of dropping it", () => {
    const scheduled = toScheduledTask(
      task("a", "2026-08-20T00:00:00.000Z", "2026-08-10T00:00:00.000Z"),
    );

    expect(scheduled?.scheduleStart.toISOString()).toBe(
      "2026-08-10T00:00:00.000Z",
    );
    expect(scheduled?.scheduleEnd.toISOString()).toBe(
      "2026-08-20T00:00:00.000Z",
    );
  });
});

describe("toScheduledTasks", () => {
  const source = {
    columns: [
      {
        tasks: [
          task("late", "2026-08-20T00:00:00.000Z", "2026-08-22T00:00:00.000Z"),
          task("undated", null, null),
          task("invalid", "nonsense", null),
        ],
      },
      {
        tasks: [
          task("early", "2026-08-01T00:00:00.000Z", "2026-08-03T00:00:00.000Z"),
        ],
      },
    ],
    plannedTasks: [task("planned", "2026-08-10T00:00:00.000Z", null)],
  };

  it("flattens columns and planned tasks, sorted by start date", () => {
    const scheduled = toScheduledTasks(source);
    expect(scheduled.map((entry) => entry.id)).toEqual([
      "early",
      "planned",
      "late",
    ]);
    expect(scheduled[1].scheduleEnd.toISOString()).toBe(
      "2026-08-10T00:00:00.000Z",
    );
  });
});
