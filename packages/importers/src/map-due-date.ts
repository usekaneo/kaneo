import { toIsoDate } from "./dates.js";
import type { ImportedTask } from "./types.js";

export function mapDueDate(
  value: string | null | undefined,
  timeZone?: string | null,
): Pick<ImportedTask, "dueDate" | "dueDateTimeZone"> {
  if (typeof value !== "string") return {};
  const raw = value.trim();
  const dueDate = toIsoDate(raw);
  if (!dueDate) return {};

  // Midnight in a full timestamp is not evidence that the source supplied a day.
  if (/^\d{4}-\d{2}-\d{2}$/.test(raw)) {
    // Let Kaneo resolve a supplied local day after it has validated the zone.
    if (timeZone) return { dueDate: raw, dueDateTimeZone: timeZone };
    return { dueDate, dueDateTimeZone: "UTC" };
  }
  return timeZone ? { dueDate, dueDateTimeZone: timeZone } : { dueDate };
}
