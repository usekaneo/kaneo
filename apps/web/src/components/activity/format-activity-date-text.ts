import { displayDueDate } from "@/lib/display-due-date";
import { formatDateMedium } from "@/lib/format";

export function formatActivityDateText(value: unknown, timeZone?: unknown) {
  const raw = String(value);
  const due = displayDueDate({
    dueDate: raw,
    dueDateTimeZone: typeof timeZone === "string" ? timeZone : null,
  });
  const formatted = due && formatDateMedium(due);
  if (formatted) return formatted;

  // Older activity entries stored US calendar dates as text.
  const slashMatch = raw.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
  if (!slashMatch) return raw;
  const [, month, day, year] = slashMatch;
  return (
    formatDateMedium(
      `${year}-${month.padStart(2, "0")}-${day.padStart(2, "0")}`,
    ) || raw
  );
}
