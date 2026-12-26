import { and, isNotNull, isNull, or, type SQL, sql } from "drizzle-orm";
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
  const { dueDate, dueDateTimeZone, createdAt } = taskTable;
  const start = new Date(now.getTime() - REMINDER_WINDOW_MINUTES * 60_000);
  const clock = sql`${now.toISOString()}::timestamp`;
  const lead = sql`(${leadTimeMinutes} * interval '1 minute')`;
  const first = sql`${start.toISOString()}::timestamp + ${lead}`;
  const last = sql`${clock} + ${lead}`;
  const created = integrationCreatedAt
    ? sql`greatest(${createdAt}, ${integrationCreatedAt.toISOString()}::timestamp)`
    : sql`${createdAt}`;
  const legacyEnd = sql`${dueDate} + interval '24 hours'`;
  const legacy = and(
    isNull(dueDateTimeZone),
    sql`${dueDate} BETWEEN ${first} - interval '24 hours' AND ${last} - interval '24 hours'`,
    sql`${created} + ${lead} <= ${legacyEnd}`,
    sql`(${lead} = interval '0' OR ${clock} < ${legacyEnd})`,
  );

  // Keep the range on the index even for repeated days. Comparing local
  // dates avoids asking PostgreSQL to choose between two possible midnights.
  const earliest = new Date(start.getTime() - 2 * DUE_DATE_DURATION_MS);
  const day = (instant: SQL) =>
    sql`(((${instant}) AT TIME ZONE 'UTC') AT TIME ZONE ${dueDateTimeZone})::date`;
  const dueDay = day(sql`${dueDate}`);
  // The target may equal the creation or catch-up cutoff, so check the
  // last representable instant before that inclusive lower bound.
  const lower = sql`greatest(${first}, ${created} + ${lead}) - interval '1 microsecond'`;
  const calendar = and(
    isNotNull(dueDateTimeZone),
    sql`${dueDate} BETWEEN ${earliest.toISOString()}::timestamp + ${lead} AND ${last}`,
    sql`${dueDay} < ${day(last)}`,
    sql`${day(lower)} <= ${dueDay}`,
    sql`(${lead} = interval '0' OR ${day(clock)} <= ${dueDay})`,
  );
  return or(legacy, calendar);
}
