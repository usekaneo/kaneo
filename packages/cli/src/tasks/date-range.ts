import { Result } from "effect";
import { InvalidArgument } from "../errors/errors.js";
import { displayDueDate } from "./due-date.js";

export function checkDateRange(
  start: string | null | undefined,
  due: string | null | undefined,
  timeZone?: string | null,
): Result.Result<void, InvalidArgument> {
  if (!start || !due) return Result.succeed(undefined);
  const reversed = timeZone
    ? displayDueDate(start, timeZone) > displayDueDate(due, timeZone)
    : Date.parse(start) > Date.parse(due);
  if (reversed) {
    return Result.fail(
      new InvalidArgument({
        message: "The start date is after the due date.",
        hint: "Pick an earlier start or set both --start and --due.",
      }),
    );
  }
  return Result.succeed(undefined);
}
