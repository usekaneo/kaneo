import { expect, test } from "vite-plus/test";
import { buildMonthWeeks, packWeekLanes } from "./calendar-model";
import { MOCK_PROJECTS } from "./mock-data";
import { scheduleColumns, scheduledTasks } from "./schedule";

const column = MOCK_PROJECTS[0].columns.find((item) => item.tasks.length)!;
const task = column.tasks[0];

test("timeline and calendar use the same fallback and reversed date ranges", () => {
  const tasks = scheduledTasks([
    {
      ...column,
      tasks: [
        { ...task, startDate: "2026-03-30", dueDate: "2026-03-28" },
        { ...task, startDate: null, dueDate: "2026-03-30" },
        { ...task, startDate: "2026-03-28", dueDate: "invalid" },
        { ...task, startDate: null, dueDate: null },
      ],
    },
  ]);
  const start = new Date(2026, 2, 28);
  expect(tasks.map((item) => scheduleColumns(item, start, 3))).toEqual([
    {
      columnStart: 1,
      columnEnd: 4,
      continuesBefore: false,
      continuesAfter: false,
    },
    {
      columnStart: 3,
      columnEnd: 4,
      continuesBefore: false,
      continuesAfter: false,
    },
    {
      columnStart: 1,
      columnEnd: 2,
      continuesBefore: false,
      continuesAfter: false,
    },
  ]);
});

test("week boundaries clip bars and adjacent tasks can share a lane", () => {
  const week = buildMonthWeeks(new Date(2026, 2, 1))[0];
  const tasks = scheduledTasks([
    {
      ...column,
      tasks: [
        {
          ...task,
          id: "across",
          startDate: "2026-02-20",
          dueDate: "2026-03-03",
        },
        { ...task, id: "first", startDate: null, dueDate: "2026-02-23" },
        { ...task, id: "second", startDate: "2026-02-24", dueDate: null },
        { ...task, id: "later", startDate: "2026-03-02", dueDate: null },
      ],
    },
  ]);
  const { segments, laneCount } = packWeekLanes(week, tasks);
  expect(laneCount).toBe(2);
  expect(segments.map(({ task, lane }) => [task.id, lane])).toEqual([
    ["across", 0],
    ["first", 1],
    ["second", 1],
  ]);
  expect(segments[0]).toMatchObject({
    columnStart: 1,
    columnEnd: 8,
    continuesBefore: true,
    continuesAfter: true,
  });
});
