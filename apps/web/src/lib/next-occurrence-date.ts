import { nextOccurrenceDate } from "@kaneo/calendar";
import type { TaskRecurrence } from "@/types/task/recurrence";

export function upcomingOccurrences(
  dueDate: Date,
  recurrence: TaskRecurrence,
  count: number,
) {
  const dates: Date[] = [];
  let date = dueDate;
  for (let index = 0; index < count; index += 1) {
    date = nextOccurrenceDate(date, recurrence);
    // Older browsers may not recognize the server's IANA zone yet.
    if (!Number.isFinite(date.getTime())) break;
    dates.push(date);
  }
  return dates;
}
