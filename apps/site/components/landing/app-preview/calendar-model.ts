import {
  eachDayOfInterval,
  endOfMonth,
  endOfWeek,
  startOfMonth,
  startOfWeek,
} from "date-fns";
import { scheduleColumns, type ScheduledTask } from "./schedule";

export function buildMonthWeeks(month: Date) {
  const days = eachDayOfInterval({
    start: startOfWeek(startOfMonth(month), { weekStartsOn: 1 }),
    end: endOfWeek(endOfMonth(month), { weekStartsOn: 1 }),
  });
  const weeks: Date[][] = [];
  for (let index = 0; index < days.length; index += 7) {
    weeks.push(days.slice(index, index + 7));
  }
  return weeks;
}

export function packWeekLanes(week: Date[], tasks: ScheduledTask[]) {
  const candidates = tasks.flatMap((task) => {
    const span = scheduleColumns(task, week[0], week.length);
    return span ? [{ task, ...span }] : [];
  });
  // Place longer bars first when they start together, then keep ties stable.
  candidates.sort(
    (left, right) =>
      left.columnStart - right.columnStart ||
      right.columnEnd - left.columnEnd ||
      left.task.id.localeCompare(right.task.id),
  );

  const nextFree: number[] = [];
  const segments = candidates.map((candidate) => {
    const free = nextFree.findIndex(
      (column) => column <= candidate.columnStart,
    );
    const lane = free === -1 ? nextFree.length : free;
    nextFree[lane] = candidate.columnEnd;
    return { ...candidate, lane };
  });
  return { segments, laneCount: nextFree.length };
}
