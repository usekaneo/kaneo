import { TZDate } from "@date-fns/tz";
import { addDays, addMilliseconds, differenceInCalendarDays } from "date-fns";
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
  const due = parseTaskDate(selectedDay ?? task.dueDate);
  let start = parseTaskDate(task.startDate);
  if (!start && !due) return null;
  // The server can clamp a calendar due date to a later start on the same
  // day. Move both ends together, keeping the original clock time.
  if (
    selectedDay &&
    due &&
    start &&
    task.startDate === task.dueDate &&
    task.dueDateTimeZone
  ) {
    const local = new TZDate(start, task.dueDateTimeZone);
    due.setHours(
      local.getHours(),
      local.getMinutes(),
      local.getSeconds(),
      local.getMilliseconds(),
    );
    start = due;
  }

  const movedStart = start && addDays(start, deltaDays);
  let movedDue = due && addDays(due, deltaDays);
  // A nonexistent local start time can shift forward to or past the due time.
  // Preserve the original elapsed duration in that case.
  if (
    start &&
    due &&
    start < due &&
    movedStart &&
    movedDue &&
    movedStart >= movedDue
  ) {
    movedDue = addMilliseconds(movedStart, due.getTime() - start.getTime());
  }
  return {
    ...(movedStart && { startDate: movedStart.toISOString() }),
    ...(movedDue && { dueDate: movedDue.toISOString() }),
    ...(movedDue &&
      selectedDay && {
        dueDateTimeZone:
          Intl.DateTimeFormat().resolvedOptions().timeZone || undefined,
      }),
  };
}
