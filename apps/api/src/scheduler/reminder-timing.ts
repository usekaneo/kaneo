import { dueDateExpiration } from "../task/due-date-expiration";

export { DAY_MS as DUE_DATE_DURATION_MS } from "@kaneo/calendar";

const MINUTE_MS = 60 * 1000;
export const REMINDER_WINDOW_MINUTES = 24 * 60;
export const MAX_REMINDER_LEAD_MINUTES = 30 * 24 * 60;

// Null means no delivery. Zero is the overdue notification.
export function reminderMinutes({
  dueDate,
  dueDateTimeZone,
  leadTimeMinutes,
  now,
  createdAt,
  integrationCreatedAt,
}: {
  dueDate: Date;
  dueDateTimeZone?: string | null;
  leadTimeMinutes: number;
  now: Date;
  createdAt?: Date;
  integrationCreatedAt?: Date;
}) {
  const end = dueDateExpiration(dueDate, dueDateTimeZone).getTime();
  const target = end - leadTimeMinutes * MINUTE_MS;
  const elapsed = now.getTime() - target;
  if (
    elapsed < 0 ||
    elapsed > REMINDER_WINDOW_MINUTES * MINUTE_MS ||
    (leadTimeMinutes > 0 && now.getTime() >= end) ||
    (createdAt && createdAt.getTime() > target) ||
    (integrationCreatedAt && integrationCreatedAt.getTime() > target)
  )
    return null;

  return Math.max(0, Math.ceil((end - now.getTime()) / MINUTE_MS));
}
