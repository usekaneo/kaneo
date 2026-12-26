import { DAY_MS, startOfCalendarDay } from "@kaneo/calendar";

export function dueDateExpiration(dueDate: Date, timeZone?: string | null) {
  // Existing timestamps carry no evidence of the originally selected day.
  return timeZone
    ? startOfCalendarDay(dueDate, timeZone, 1)
    : new Date(dueDate.getTime() + DAY_MS);
}
