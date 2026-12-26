import { tz } from "@date-fns/tz";
import { parseISO } from "date-fns/parseISO";
import { selectedDueDay } from "@/lib/display-due-date";
import type Task from "@/types/task";

// Match the instant used by the server for both filtering and ordering.
export function workspaceDueTime(
  task: Pick<Task, "dueDate" | "dueDateTimeZone">,
  viewerZone?: string,
) {
  if (!task.dueDate) return null;
  const day = viewerZone && selectedDueDay(task);
  const instant =
    day && viewerZone
      ? parseISO(day, { in: tz(viewerZone) }).getTime()
      : new Date(task.dueDate).getTime();
  return Number.isNaN(instant) ? null : instant;
}
