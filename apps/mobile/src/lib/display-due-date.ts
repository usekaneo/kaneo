import type { Task } from "./api/types";

type DueDate = Pick<Task, "dueDate" | "dueDateTimeZone">;

const dayFormats = new Map<string, Intl.DateTimeFormat>();

// Extract a stable ISO day for the existing local calendar and formatting
// helpers. The original task keeps the exact API timestamp.
export function displayDueDate(task?: DueDate | null): string | null {
  const { dueDate, dueDateTimeZone } = task ?? {};
  if (!dueDate) return null;
  if (!dueDateTimeZone || /^\d{4}-\d{2}-\d{2}$/.test(dueDate)) return dueDate;

  try {
    let format = dayFormats.get(dueDateTimeZone);
    if (!format) {
      format = new Intl.DateTimeFormat("en-US", {
        timeZone: dueDateTimeZone,
        year: "numeric",
        month: "2-digit",
        day: "2-digit",
      });
      dayFormats.set(dueDateTimeZone, format);
    }
    const parts = format.formatToParts(new Date(dueDate));
    const year = parts.find((part) => part.type === "year")?.value;
    const month = parts.find((part) => part.type === "month")?.value;
    const day = parts.find((part) => part.type === "day")?.value;
    if (!year || !month || !day) return dueDate;
    return `${year.padStart(4, "0")}-${month}-${day}`;
  } catch {
    // Older devices can lack a time zone or formatToParts.
    return dueDate;
  }
}
