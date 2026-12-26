import { tzOffset } from "@date-fns/tz";

export const DUE_DATE_DURATION_MS = 24 * 60 * 60 * 1000;

// The UTC date here represents the written calendar day. Start with the prior
// offset so a repeated midnight selects its first occurrence. If midnight
// falls in a gap, keep the first valid time after the jump.
export function calendarMidnight(day: Date, zone: string) {
  const wall = day.getTime();
  const offset = (instant: number) =>
    tzOffset(zone, new Date(instant)) * 60_000;
  const first = wall - offset(wall - DUE_DATE_DURATION_MS);
  const corrected = wall - offset(first);
  if (first === corrected || corrected + offset(corrected) >= wall)
    return new Date(corrected);
  return new Date(first);
}

export function dueDateExpiration(dueDate: Date, timeZone?: string | null) {
  // Existing timestamps carry no evidence of the originally selected day.
  if (!timeZone) return new Date(dueDate.getTime() + DUE_DATE_DURATION_MS);
  // Advance the date without carrying a clock time that might not exist tomorrow.
  const day = new Date(
    dueDate.getTime() + tzOffset(timeZone, dueDate) * 60_000,
  );
  day.setUTCHours(24, 0, 0, 0);
  return calendarMidnight(day, timeZone);
}
