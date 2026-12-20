import { differenceInCalendarDays } from "date-fns";
import { parseTaskDate } from "@/lib/task-schedule";

export const DUE_BUCKETS = [
  "overdue",
  "today",
  "thisWeek",
  "later",
  "noDueDate",
] as const;

export type DueBucket = (typeof DUE_BUCKETS)[number];

// Calendar days in the viewer's timezone, so "today" flips at their midnight.
export function getDueBucket(
  dueDate: string | null,
  now = new Date(),
): DueBucket {
  const due = parseTaskDate(dueDate);
  if (!due) return "noDueDate";

  const days = differenceInCalendarDays(due, now);
  if (days < 0) return "overdue";
  if (days === 0) return "today";
  if (days <= 7) return "thisWeek";
  return "later";
}
