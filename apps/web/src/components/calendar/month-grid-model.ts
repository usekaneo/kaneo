import {
  addDays,
  eachDayOfInterval,
  endOfMonth,
  endOfWeek,
  startOfDay,
  startOfMonth,
  startOfWeek,
} from "date-fns";

export const DAYS_PER_WEEK = 7;

export type WeekStartsOn = 0 | 1 | 2 | 3 | 4 | 5 | 6;

/**
 * Any task already normalized by `toScheduledTasks`. Kept minimal so the layout
 * math stays independent of the task payload.
 */
export type PackableTask = {
  id: string;
  scheduleStart: Date;
  scheduleEnd: Date;
};

export type WeekSegment<TTask extends PackableTask> = {
  task: TTask;
  lane: number;
  /** 1-based CSS grid line where the bar starts. */
  columnStart: number;
  /** Exclusive CSS grid line where the bar ends. */
  columnEnd: number;
  continuesBefore: boolean;
  continuesAfter: boolean;
};

type WeekLayout<TTask extends PackableTask> = {
  segments: Array<WeekSegment<TTask>>;
  /** Per weekday index, how many tasks did not fit within `maxLanes`. */
  hiddenCountByDay: number[];
  /**
   * Per weekday index, every task overlapping that day — visible or not — in
   * the same order the lanes were packed. Backs the overflow popover.
   */
  tasksByDay: TTask[][];
};

/**
 * Week-aligned month grid: always whole weeks, so the first and last row can
 * carry days from the neighbouring months.
 */
export function buildMonthWeeks(
  visibleMonth: Date,
  weekStartsOn: WeekStartsOn,
): Date[][] {
  const gridStart = startOfWeek(startOfMonth(visibleMonth), { weekStartsOn });
  const gridEnd = endOfWeek(endOfMonth(visibleMonth), { weekStartsOn });
  const days = eachDayOfInterval({ start: gridStart, end: gridEnd });

  const weeks: Date[][] = [];
  for (let index = 0; index < days.length; index += DAYS_PER_WEEK) {
    weeks.push(days.slice(index, index + DAYS_PER_WEEK));
  }

  return weeks;
}

/**
 * Clips every task overlapping the week to that week's seven columns, then
 * greedily packs the clipped segments into lanes so overlapping tasks stack
 * instead of colliding. Segments past `maxLanes` are reported per day so the
 * cell can render an overflow hint.
 */
export function packWeekLanes<TTask extends PackableTask>(
  week: Date[],
  tasks: TTask[],
  maxLanes: number,
): WeekLayout<TTask> {
  const hiddenCountByDay = new Array<number>(DAYS_PER_WEEK).fill(0);
  const tasksByDay: TTask[][] = Array.from({ length: DAYS_PER_WEEK }, () => []);
  const weekStart = week[0];

  if (!weekStart) {
    return { segments: [], hiddenCountByDay, tasksByDay };
  }

  const firstDay = startOfDay(weekStart).getTime();
  const nextWeek = startOfDay(addDays(weekStart, DAYS_PER_WEEK)).getTime();
  const firstWeekday = weekStart.getDay();
  const dayIndex = (date: Date) =>
    (date.getDay() - firstWeekday + DAYS_PER_WEEK) % DAYS_PER_WEEK;
  const candidates: Array<Omit<WeekSegment<TTask>, "lane">> = [];

  for (const task of tasks) {
    const start = task.scheduleStart.getTime();
    const end = task.scheduleEnd.getTime();
    if (end < firstDay || start >= nextWeek) continue;

    const continuesBefore = start < firstDay;
    const continuesAfter = end >= nextWeek;
    candidates.push({
      task,
      columnStart: continuesBefore ? 1 : dayIndex(task.scheduleStart) + 1,
      columnEnd: continuesAfter
        ? DAYS_PER_WEEK + 1
        : dayIndex(task.scheduleEnd) + 2,
      continuesBefore,
      continuesAfter,
    });
  }

  // Longest bar first within a start column, then by id for stable ties.
  candidates.sort(
    (left, right) =>
      left.columnStart - right.columnStart ||
      right.columnEnd - left.columnEnd ||
      left.task.id.localeCompare(right.task.id),
  );

  const segments: Array<WeekSegment<TTask>> = [];
  const laneNextFreeColumn: number[] = [];
  let startColumn = 0;
  let lane = 0;

  for (const candidate of candidates) {
    // A lane can't become free until the start column advances.
    if (candidate.columnStart !== startColumn) {
      startColumn = candidate.columnStart;
      lane = 0;
    }
    while (
      lane < laneNextFreeColumn.length &&
      laneNextFreeColumn[lane] > startColumn
    ) {
      lane += 1;
    }

    const visible = lane < maxLanes;
    if (visible) {
      laneNextFreeColumn[lane] = candidate.columnEnd;
      segments.push({ ...candidate, lane });
    }

    for (let column = startColumn; column < candidate.columnEnd; column += 1) {
      tasksByDay[column - 1].push(candidate.task);
      if (!visible) hiddenCountByDay[column - 1] += 1;
    }
  }

  return { segments, hiddenCountByDay, tasksByDay };
}
