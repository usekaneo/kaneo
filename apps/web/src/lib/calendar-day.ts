import { TZDate } from "@date-fns/tz";
import { isSameDay, startOfDay, subHours, subMinutes } from "date-fns";

export function calendarTime(now: Date, zone?: string | null) {
  if (!zone) return now;
  const zoned = new TZDate(now.getTime(), zone);
  return Number.isFinite(zoned.getTime()) ? zoned : now;
}

// Date-only strings are displayed as local dates. Project "today" into the
// same coordinates before comparing the two calendar days.
export function calendarDay(now: Date, zone?: string | null) {
  const day = calendarTime(now, zone);
  return new Date(day.getFullYear(), day.getMonth(), day.getDate());
}

export function calendarStart(now: Date) {
  const start = startOfDay(now);
  // A repeated midnight can resolve to its later occurrence on another host.
  const overlap =
    start.getTimezoneOffset() - subHours(start, 12).getTimezoneOffset();
  if (overlap > 0) {
    const first = subMinutes(start, overlap);
    if (isSameDay(first, start)) return first;
  }
  return start;
}
