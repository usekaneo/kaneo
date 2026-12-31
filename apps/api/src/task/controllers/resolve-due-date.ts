import { validateDateRange } from "../../utils/validate-dates";

// Pickers send local midnight. On the start day, the start itself is the
// earliest valid due instant. API callers without a picker zone keep exact times.
export function dueDateResolver(due: Date | null, timeZone?: string | null) {
  let calendar: Intl.DateTimeFormat | undefined;
  let day: string | undefined;
  return (start: Date | null) => {
    if (start && due && start > due && timeZone) {
      calendar ??= new Intl.DateTimeFormat("en-US", { timeZone });
      day ??= calendar.format(due);
      if (calendar.format(start) === day) return start;
    }
    validateDateRange(start, due);
    return due;
  };
}
