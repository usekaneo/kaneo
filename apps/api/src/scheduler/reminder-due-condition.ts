import { and, gt, type SQL, sql } from "drizzle-orm";
import { taskTable } from "../database/schema";
import {
  DUE_DATE_DURATION_MS,
  REMINDER_WINDOW_MINUTES,
} from "./reminder-timing";

export function reminderDueCondition(
  now: Date,
  leadTimeMinutes: SQL | number,
  integrationCreatedAt?: Date,
) {
  // Shift the bounds so overdue and project reminders can use the due-date index.
  const end = new Date(now.getTime() - DUE_DATE_DURATION_MS);
  const start = new Date(end.getTime() - REMINDER_WINDOW_MINUTES * 60_000);
  const lead = sql`(${leadTimeMinutes} * interval '1 minute')`;
  const scheduledAt = sql`${taskTable.dueDate} + ${DUE_DATE_DURATION_MS} * interval '1 millisecond' - ${lead}`;
  return and(
    sql`${taskTable.dueDate} BETWEEN ${start.toISOString()}::timestamp + ${lead}
      AND ${end.toISOString()}::timestamp + ${lead}`,
    leadTimeMinutes === 0 ? undefined : gt(taskTable.dueDate, end),
    sql`${taskTable.createdAt} <= ${scheduledAt}`,
    integrationCreatedAt
      ? sql`${integrationCreatedAt.toISOString()}::timestamp <= ${scheduledAt}`
      : undefined,
  );
}
