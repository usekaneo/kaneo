import { validateDateRange } from "../../utils/validate-dates";

// Pickers send local midnight. On the start day, the start itself is the
// earliest valid due instant. API callers without a picker zone keep exact times.
export function dueDateResolver(due: Date | null, timeZone?: string) {
  const calendar = timeZone
    ? new Intl.DateTimeFormat("en-US", { timeZone })
    : null;
  const day = due && calendar?.format(due);
  return (start: Date | null) => {
    if (
      start &&
      due &&
      start > due &&
      calendar &&
      calendar.format(start) === day
    )
      return start;
    validateDateRange(start, due);
    return due;
  };
}
