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

// Both arguments represent calendar days in the same time zone.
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
