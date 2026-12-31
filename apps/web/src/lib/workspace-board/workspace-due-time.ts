import { fromWallTime } from "@kaneo/calendar";
import { selectedDueDay } from "@/lib/display-due-date";
import type Task from "@/types/task";

// Match the instant used by the server for both filtering and ordering.
export function workspaceDueTime(
  task: Pick<Task, "dueDate" | "dueDateTimeZone">,
  viewerZone?: string,
) {
  if (!task.dueDate) return null;
  const day = viewerZone && selectedDueDay(task);
  // PostgreSQL uses the later instant when a viewer's midnight repeats.
  const instant =
    day && viewerZone
      ? fromWallTime(new Date(day), viewerZone, "later").getTime()
      : new Date(task.dueDate).getTime();
  return Number.isNaN(instant) ? null : instant;
}
