import { addDays, addMilliseconds, differenceInCalendarDays } from "date-fns";
import { parseTaskDate, type SchedulableTask } from "@/lib/task-schedule";

export function moveCalendarTask(
  task: SchedulableTask,
  grabbedDay: Date,
  targetDay: Date,
): { startDate?: string; dueDate?: string } | null {
  const deltaDays = differenceInCalendarDays(targetDay, grabbedDay);
  if (!Number.isFinite(deltaDays) || deltaDays === 0) return null;

  const start = parseTaskDate(task.startDate);
  const due = parseTaskDate(task.dueDate);
  if (!start && !due) return null;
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
  };
}
