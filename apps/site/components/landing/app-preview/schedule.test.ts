import { expect, test } from "vite-plus/test";
import { buildMonthWeeks, packWeekLanes } from "./calendar-model";
import { MOCK_PROJECTS } from "./mock-data";
import { scheduledTasks } from "./schedule";

const column = MOCK_PROJECTS[0].columns.find((item) => item.tasks.length)!;
const task = column.tasks[0];

test("packs reversed and one-sided task dates into the visible week", () => {
  const week = buildMonthWeeks(new Date(2026, 2, 1))[0];
  const tasks = scheduledTasks([
    {
      ...column,
      tasks: [
        {
          ...task,
          id: "across",
          startDate: "2026-03-03",
          dueDate: "2026-02-20",
        },
        { ...task, id: "first", startDate: null, dueDate: "2026-02-23" },
        { ...task, id: "second", startDate: "2026-02-24", dueDate: "invalid" },
        { ...task, id: "undated", startDate: null, dueDate: null },
        { ...task, id: "later", startDate: "2026-03-02", dueDate: null },
      ],
    },
  ]);
  const { segments, laneCount } = packWeekLanes(week, tasks);
  expect(laneCount).toBe(2);
  expect(
    segments.map(({ task, lane, columnStart, columnEnd }) => [
      task.id,
      lane,
      columnStart,
      columnEnd,
    ]),
  ).toEqual([
    ["across", 0, 1, 8],
    ["first", 1, 1, 2],
    ["second", 1, 2, 3],
  ]);
  expect(segments[0]).toMatchObject({
    continuesBefore: true,
    continuesAfter: true,
  });
});
