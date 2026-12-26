import { startOfCalendarDay, wallTime } from "@kaneo/calendar";

// Date-only strings are displayed as local dates. Project "today" into the
// same coordinates before comparing the two calendar days.
export function calendarDay(now: Date, zone?: string | null) {
  if (zone) {
    const day = wallTime(now, zone);
    if (Number.isFinite(day.getTime())) {
      return new Date(
        day.getUTCFullYear(),
        day.getUTCMonth(),
        day.getUTCDate(),
      );
    }
  }
  return new Date(now.getFullYear(), now.getMonth(), now.getDate());
}

export function calendarStart(now: Date, zone: string, days = 0) {
  if (zone) {
    const start = startOfCalendarDay(now, zone, days);
    if (Number.isFinite(start.getTime())) return start;
  }
  // An older browser may not recognize the recorded zone.
  return new Date(now.getFullYear(), now.getMonth(), now.getDate() + days);
}
