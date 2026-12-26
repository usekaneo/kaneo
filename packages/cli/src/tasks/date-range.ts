import { Result } from "effect";
import { InvalidArgument } from "../errors/errors.js";
import { displayDueDate } from "./due-date.js";

function localDay(value: string, timeZone?: string | null): number | null {
  const date = displayDueDate(value, timeZone);
  if (Number.isNaN(date.getTime())) return null;
  return date.getFullYear() * 10_000 + date.getMonth() * 100 + date.getDate();
}

export function checkDateRange(
  start: string | null | undefined,
  due: string | null | undefined,
  timeZone?: string | null,
): Result.Result<void, InvalidArgument> {
  const startDay = start ? localDay(start, timeZone) : null;
  const dueDay = due ? localDay(due, timeZone) : null;
  if (startDay !== null && dueDay !== null && startDay > dueDay) {
    return Result.fail(
      new InvalidArgument({
        message: "The start date is after the due date.",
        hint: "Pick a start date on or before the due date, or move the due date with --due.",
      }),
    );
  }
  return Result.succeed(undefined);
}
