import { wallTime } from "@kaneo/calendar";
import type Task from "@/types/task";

type DueDate = Pick<Task, "dueDate" | "dueDateTimeZone">;

// Preserve calendar selections across time zones without guessing a day for
// legacy timestamps. An older browser may not recognize the stored zone.
export function selectedDueDay({ dueDate, dueDateTimeZone }: DueDate) {
  if (!dueDate) return null;
  if (/^\d{4}-\d{2}-\d{2}$/.test(dueDate)) return dueDate;
  if (!dueDateTimeZone) return null;

  const zoned = wallTime(new Date(dueDate), dueDateTimeZone);
  return Number.isFinite(zoned.getTime())
    ? zoned.toISOString().slice(0, 10)
    : null;
}

export function displayDueDate(task?: DueDate) {
  if (!task?.dueDate) return null;
  return selectedDueDay(task) ?? task.dueDate;
}

// Calendar views render the whole range in the zone of the selected day.
export function selectedStartDay(
  task: Pick<Task, "startDate" | "dueDate" | "dueDateTimeZone">,
) {
  if (!task.dueDate || !task.dueDateTimeZone) return null;
  return selectedDueDay({
    dueDate: task.startDate,
    dueDateTimeZone: task.dueDateTimeZone,
  });
}
