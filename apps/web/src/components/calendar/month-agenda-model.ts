import {
  addDays,
  eachDayOfInterval,
  endOfMonth,
  startOfDay,
  startOfMonth,
} from "date-fns";
import type { PackableTask } from "./month-grid-model";

type AgendaDay<TTask extends PackableTask> = {
  day: Date;
  tasks: TTask[];
};

/**
 * Days of `visibleMonth` that have at least one task scheduled on them, in
 * order. A multi-day task appears under every day it spans, like a schedule
 * view, so each day reads on its own.
 */
export function buildMonthAgenda<TTask extends PackableTask>(
  visibleMonth: Date,
  tasks: TTask[],
): Array<AgendaDay<TTask>> {
  const days = eachDayOfInterval({
    start: startOfMonth(visibleMonth),
    end: endOfMonth(visibleMonth),
  });
  const lastDay = days.at(-1);
  if (!lastDay) return [];

  const agenda: Array<AgendaDay<TTask>> = days.map((day) => ({
    day,
    tasks: [],
  }));
  const dayStarts = days.map((day) => day.getTime());
  const nextMonth = startOfDay(addDays(lastDay, 1)).getTime();

  for (const task of tasks) {
    const start = task.scheduleStart.getTime();
    const end = task.scheduleEnd.getTime();
    if (end < dayStarts[0] || start >= nextMonth) continue;

    // Use local day boundaries, including the day containing each endpoint.
    let index = 0;
    while (index + 1 < days.length && dayStarts[index + 1] <= start) index += 1;
    while (index < days.length && dayStarts[index] <= end) {
      agenda[index].tasks.push(task);
      index += 1;
    }
  }

  return agenda.filter((entry) => entry.tasks.length > 0);
}
