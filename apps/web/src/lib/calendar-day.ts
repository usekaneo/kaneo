import { TZDate } from "@date-fns/tz";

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
