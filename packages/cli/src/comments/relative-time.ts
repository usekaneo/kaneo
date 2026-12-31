import { calendarDate, calendarDaysBetween } from "../render/calendar.js";

const MINUTE = 60 * 1000;
const HOUR = 60 * MINUTE;
const RECENT_HOURS = 6;

export function relativeTime(date: Date, now: Date): string {
  if (Number.isNaN(date.getTime())) return "";
  const elapsed = now.getTime() - date.getTime();
  if (elapsed < -MINUTE) return calendarDate(date, now);
  if (elapsed < MINUTE) return "just now";
  if (elapsed < HOUR) return `${Math.floor(elapsed / MINUTE)}m ago`;
  const days = calendarDaysBetween(now, date);
  if (days === 0 || elapsed < RECENT_HOURS * HOUR) {
    return `${Math.floor(elapsed / HOUR)}h ago`;
  }
  if (days === 1) return "Yesterday";
  if (days < 7) return `${days}d ago`;
  return calendarDate(date, now);
}
