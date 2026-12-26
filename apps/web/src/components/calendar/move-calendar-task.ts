import { instantOnCalendarDay, wallTime } from "@kaneo/calendar";
import {
  addDays,
  addMilliseconds,
  differenceInCalendarDays,
  isSameDay,
} from "date-fns";
import { selectedDueDay } from "@/lib/display-due-date";
import { parseTaskDate, type SchedulableTask } from "@/lib/task-schedule";

export function moveCalendarTask(
  task: SchedulableTask,
  grabbedDay: Date,
  targetDay: Date,
): { startDate?: string; dueDate?: string; dueDateTimeZone?: string } | null {
  const deltaDays = differenceInCalendarDays(targetDay, grabbedDay);
  if (!Number.isFinite(deltaDays) || deltaDays === 0) return null;

  const selectedDay = selectedDueDay(task);
  const due = parseTaskDate(task.dueDate);
  const start = parseTaskDate(task.startDate);
  if (!start && !due) return null;
  const zone = task.dueDateTimeZone;
  const viewer =
    selectedDay && Intl.DateTimeFormat().resolvedOptions().timeZone;
  // Shift both wall times in the same calendar. Mixing a viewer-local
  // start with the selected due day can turn a valid range backwards.
  const move = (instant: Date, source: string | null) => {
    if (!zone || !viewer) return addDays(instant, deltaDays);
    const wall =
      source?.length === 10 ? new Date(source) : wallTime(instant, zone);
    wall.setUTCDate(wall.getUTCDate() + deltaDays);
    return instantOnCalendarDay(wall, viewer);
  };
  let movedStart = start && move(start, task.startDate);
  let movedDue = due && move(due, task.dueDate);
  // A skipped or repeated hour can make distinct times coincide or reverse.
  // Preserve the elapsed duration without spilling into the next due day.
  if (
    start &&
    due &&
    start < due &&
    movedStart &&
    movedDue &&
    movedStart >= movedDue
  ) {
    const duration = due.getTime() - start.getTime();
    const adjustedDue = addMilliseconds(movedStart, duration);
    if (viewer && !isSameDay(adjustedDue, movedDue)) {
      movedStart = addMilliseconds(movedDue, -duration);
    } else {
      movedDue = adjustedDue;
    }
  }
  return {
    ...(movedStart && { startDate: movedStart.toISOString() }),
    ...(movedDue && { dueDate: movedDue.toISOString() }),
    ...(movedDue && viewer && { dueDateTimeZone: viewer }),
  };
}
