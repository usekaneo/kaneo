import { TZDate } from "@date-fns/tz";
import { HTTPException } from "hono/http-exception";
import { validateAndParseDate } from "../utils/validate-dates";
import { canonicalTimeZone } from "./is-time-zone";
import { calendarMidnight } from "./due-date-expiration";

export function parseDueDate(
  value: string | null | undefined,
  inputZone?: string | null,
) {
  const timeZone = inputZone == null ? null : canonicalTimeZone(inputZone);
  if (inputZone != null && !timeZone) {
    throw new HTTPException(400, { message: "Unknown dueDateTimeZone" });
  }
  if (value == null) {
    if (timeZone != null) {
      throw new HTTPException(400, {
        message: "dueDateTimeZone requires a dueDate",
      });
    }
    return { dueDate: null, dueDateTimeZone: null };
  }

  const day = value.trim();
  const instant = validateAndParseDate(day, "dueDate");
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) {
    return { dueDate: instant, dueDateTimeZone: timeZone };
  }
  if (!timeZone) return { dueDate: instant, dueDateTimeZone: "UTC" };

  // A bare day is local to the picker. Some zones have skipped a whole day.
  const local = calendarMidnight(instant, timeZone);
  if (new TZDate(local, timeZone).toISOString().slice(0, 10) !== day) {
    throw new HTTPException(400, {
      message: "The dueDate does not exist in this time zone",
    });
  }
  return { dueDate: local, dueDateTimeZone: timeZone };
}
