import { addDays, differenceInCalendarDays } from "date-fns";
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
  return {
    ...(start && { startDate: addDays(start, deltaDays).toISOString() }),
    ...(due && { dueDate: addDays(due, deltaDays).toISOString() }),
  };
}
