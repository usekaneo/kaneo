import { TZDate } from "@date-fns/tz";
import { addDays } from "date-fns/addDays";
import { startOfDay } from "date-fns/startOfDay";

export const DUE_DATE_DURATION_MS = 24 * 60 * 60 * 1000;

export function dueDateExpiration(dueDate: Date, timeZone?: string | null) {
  // Existing timestamps carry no evidence of the originally selected day.
  if (!timeZone) return new Date(dueDate.getTime() + DUE_DATE_DURATION_MS);
  const local = new TZDate(dueDate.getTime(), timeZone);
  return new Date(startOfDay(addDays(local, 1)).getTime());
}
