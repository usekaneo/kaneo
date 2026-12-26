import { tzOffset } from "@date-fns/tz";

export const DAY_MS = 24 * 60 * 60 * 1000;

// Keep wall-clock components in UTC fields. Local Date setters can otherwise
// apply the server's own clock change on top of the selected zone's change.
export function wallTime(instant: Date, zone: string) {
  return new Date(instant.getTime() + tzOffset(zone, instant) * 60_000);
}

export function fromWallTime(
  wallTime: Date,
  zone: string,
  overlap: "earlier" | "later" = "earlier",
) {
  const wall = wallTime.getTime();
  const offset = (instant: number) =>
    tzOffset(zone, new Date(instant)) * 60_000;
  // Choose which side of a repeated hour to try, then refine at that instant.
  // When neither matches, move forward across the gap.
  const first = wall - offset(wall + (overlap === "later" ? DAY_MS : -DAY_MS));
  const corrected = wall - offset(first);
  if (first === corrected || corrected + offset(corrected) >= wall)
    return new Date(corrected);
  return new Date(first);
}

export function startOfCalendarDay(instant: Date, zone: string, days = 0) {
  const day = wallTime(instant, zone);
  day.setUTCHours(days * 24, 0, 0, 0);
  return fromWallTime(day, zone);
}

export function instantOnCalendarDay(day: Date, zone: string) {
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
