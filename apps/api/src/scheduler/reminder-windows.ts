import { startOfCalendarDay } from "@kaneo/calendar";
import { REMINDER_WINDOW_MINUTES } from "./reminder-timing";

type Schedule = {
  zone: string | null;
  minutes: number;
};

// SQL and the API can have different releases of the IANA time zone data.
// Compute the eligible days once per schedule, using the same clock as delivery.
export function reminderWindows(now: Date, schedules: Schedule[]) {
  const windows: Record<string, { start: Date; end: Date }[]> = {};
  for (const { zone, minutes } of schedules) {
    if (!zone) continue;
    const latest = now.getTime() + minutes * 60_000;
    const earliest = latest - REMINDER_WINDOW_MINUTES * 60_000;
    let end = startOfCalendarDay(new Date(latest), zone);
    // A catch-up interval can include two deadlines on a 23-hour day.
    while (end.getTime() >= earliest && (!minutes || end > now)) {
      const start = startOfCalendarDay(new Date(end.getTime() - 1), zone);
      if (!(start < end)) break;
      (windows[`${zone}:${minutes}`] ??= []).push({ start, end });
      end = start;
    }
  }
  return windows;
}
