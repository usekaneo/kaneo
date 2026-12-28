import {
  endOfMonth,
  endOfWeek,
  format,
  startOfMonth,
  startOfWeek,
} from "date-fns";
import { matchesDateCondition } from "@/lib/task-filters/date-condition";

export const PERIODS = ["all", "overdue", "today", "week", "month"] as const;

export type Period = (typeof PERIODS)[number];

export const parsePeriod = (raw: unknown): Period =>
  PERIODS.find((period) => period === raw) ?? "all";

/**
 * Whether a due date falls in a period relative to now. The period is kept as
 * a name, not as dates, so a remembered "today" is still today tomorrow.
 */
export function matchesPeriod(
  dueDate: string | Date | null | undefined,
  isCompleted: boolean,
  period: Period,
  options: { now?: Date; weekStartsOn?: 0 | 1 | 2 | 3 | 4 | 5 | 6 } = {},
) {
  if (period === "all") return true;
  if (!dueDate) return false;

  const now = options.now ?? new Date();
  const day = (date: Date) => format(date, "yyyy-MM-dd");
  const weekStartsOn = options.weekStartsOn ?? 1;

  switch (period) {
    case "overdue":
      return (
        !isCompleted &&
        matchesDateCondition(dueDate, { operator: "before", date: day(now) })
      );
    case "today":
      return matchesDateCondition(dueDate, {
        operator: "exact",
        date: day(now),
      });
    case "week":
      return matchesDateCondition(dueDate, {
        operator: "range",
        date: day(startOfWeek(now, { weekStartsOn })),
        end: day(endOfWeek(now, { weekStartsOn })),
      });
    case "month":
      return matchesDateCondition(dueDate, {
        operator: "range",
        date: day(startOfMonth(now)),
        end: day(endOfMonth(now)),
      });
  }
}
