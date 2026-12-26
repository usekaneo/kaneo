import { addDays } from "date-fns";
import { useCallback, useSyncExternalStore } from "react";
import { calendarDay, calendarStart, calendarTime } from "@/lib/calendar-day";

// Share one timer per zone across all visible cards, lists and task details.
const clocks = new Map<
  string,
  {
    listeners: Set<() => void>;
    midnight: number;
    stop: () => void;
  }
>();

function subscribe(zone: string, listener: () => void) {
  if (!clocks.has(zone)) {
    const listeners = new Set<() => void>();
    let timer: ReturnType<typeof setTimeout>;
    const update = () => {
      clearTimeout(timer);
      const now = calendarTime(new Date(), zone);
      const start = calendarStart(now);
      const midnight = start.getTime();
      const next = calendarStart(addDays(start, 1)).getTime();
      timer = setTimeout(update, next - now.getTime());
      clocks.set(zone, { listeners, midnight, stop });
      for (const notify of listeners) notify();
    };
    const stop = () => {
      clearTimeout(timer);
      window.removeEventListener("focus", update);
      document.removeEventListener("visibilitychange", update);
      clocks.delete(zone);
    };
    update();
    window.addEventListener("focus", update);
    document.addEventListener("visibilitychange", update);
  }
  const clock = clocks.get(zone)!;
  clock.listeners.add(listener);
  return () => {
    clock.listeners.delete(listener);
    if (!clock.listeners.size) clock.stop();
  };
}

function midnight(zone: string) {
  return (
    clocks.get(zone)?.midnight ??
    calendarStart(calendarTime(new Date(), zone)).getTime()
  );
}

export function useLocalDay(timeZone?: string | null) {
  const zone = timeZone ?? "";
  const start = useSyncExternalStore(
    useCallback((notify) => subscribe(zone, notify), [zone]),
    () => midnight(zone),
  );
  return zone ? calendarDay(new Date(start), zone).getTime() : start;
}

// At the latest midnight all selected zones have entered their current day.
export function useLatestMidnight(zones: string[]) {
  return useSyncExternalStore(
    useCallback(
      (notify) => {
        const subscriptions = zones.map((zone) => subscribe(zone, notify));
        return () => {
          for (const unsubscribe of subscriptions) unsubscribe();
        };
      },
      [zones],
    ),
    () => Math.max(...zones.map(midnight)),
  );
}
