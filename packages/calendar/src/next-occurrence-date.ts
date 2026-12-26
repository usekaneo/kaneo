import { DAY_MS, fromWallTime, wallTime } from "./wall-time.js";

export type RecurrenceRule = {
  frequency: "daily" | "weekly" | "monthly" | "yearly";
  interval: number;
  timeZone: string;
  // 0 for Sunday to 6 for Saturday, weekly rules only.
  weekdays?: number[];
};

// The next selected day in the current Monday-based week wins. Otherwise
// use the first selected day of the week 'interval' weeks from now.
function daysToAdvance(
  day: Date,
  { frequency, interval, weekdays }: RecurrenceRule,
) {
  if (frequency === "daily") return interval;
  if (!weekdays?.length) return interval * 7;
  const fromMonday = (weekday: number) => (weekday + 6) % 7;
  const days = weekdays.map(fromMonday).sort((a, b) => a - b);
  const today = fromMonday(day.getUTCDay());
  const later = days.find((weekday) => weekday > today);
  return (later ?? interval * 7 + (days[0] ?? today)) - today;
}

function occurrenceInstant(day: Date, zone: string) {
  const instant = fromWallTime(day, zone);
  if (wallTime(instant, zone).getUTCDate() === day.getUTCDate()) return instant;

  // A skipped final hour can push a late task into tomorrow. Use the last
  // instant of the requested day unless the entire day was skipped.
  const after = new Date(day);
  after.setUTCHours(24, 0, 0, 0);
  const last = new Date(fromWallTime(after, zone).getTime() - 1);
  return wallTime(last, zone).getUTCDate() === day.getUTCDate()
    ? last
    : instant;
}

export function nextOccurrenceDate(date: Date, rule: RecurrenceRule) {
  const day = wallTime(date, rule.timeZone);
  if (rule.frequency === "monthly" || rule.frequency === "yearly") {
    // Clamp month ends, e.g. January 31 to February 28.
    const wanted = day.getUTCDate();
    const months = rule.interval * (rule.frequency === "yearly" ? 12 : 1);
    day.setUTCMonth(day.getUTCMonth() + months + 1, 0);
    day.setUTCDate(Math.min(wanted, day.getUTCDate()));
  } else {
    day.setUTCDate(day.getUTCDate() + daysToAdvance(day, rule));
  }
  return occurrenceInstant(day, rule.timeZone);
}

function dayNumber(date: Date, zone: string) {
  return Math.floor(wallTime(date, zone).getTime() / DAY_MS);
}

// Preserve the number of calendar days between start and due dates.
export function nextOccurrenceDates(
  task: { startDate: Date | null; dueDate: Date | null },
  rule: RecurrenceRule,
  completedAt: Date,
) {
  const dueDate = nextOccurrenceDate(task.dueDate ?? completedAt, rule);
  if (!task.startDate || !task.dueDate) return { startDate: null, dueDate };

  const zone = rule.timeZone;
  const shift = dayNumber(dueDate, zone) - dayNumber(task.dueDate, zone);
  const start = wallTime(task.startDate, zone);
  start.setUTCDate(start.getUTCDate() + shift);
  const startDate = occurrenceInstant(start, zone);
  // A spring-forward gap can move a start past its end on the same day.
  return { startDate: startDate > dueDate ? dueDate : startDate, dueDate };
}
