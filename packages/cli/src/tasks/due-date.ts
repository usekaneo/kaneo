import { localTimeZone } from "./time-zone.js";

export type DueDate = {
  readonly dueDate: string | null;
  readonly dueDateTimeZone?: string | null;
};

export function dueDateFields({ dueDate, dueDateTimeZone }: DueDate): DueDate {
  return dueDateTimeZone === undefined
    ? { dueDate }
    : { dueDate, dueDateTimeZone };
}

// Date flags resolve to local noon. Only a new --due selection is a calendar pick.
export function calendarDueDate(value: string) {
  const date = new Date(value);
  date.setHours(0, 0, 0, 0);
  return {
    dueDate: date.toISOString(),
    dueDateTimeZone: localTimeZone(),
  };
}

export function displayDueDate(value: string, timeZone?: string | null): Date {
  if (/^\d{4}-\d{2}-\d{2}$/u.test(value)) return new Date(`${value}T00:00:00`);
  const date = new Date(value);
  if (!timeZone || Number.isNaN(date.getTime())) return date;
  try {
    const parts = new Intl.DateTimeFormat("en-US", { timeZone }).formatToParts(
      date,
    );
    const { year, month, day } = Object.fromEntries(
      parts.map(({ type, value }) => [type, value]),
    );
    return new Date(Number(year), Number(month) - 1, Number(day));
  } catch {
    // Older runtimes may not recognize the server's zone.
    return date;
  }
}
