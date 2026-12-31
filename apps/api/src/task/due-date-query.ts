import { gte, lte, type SQL, sql } from "drizzle-orm";
import { taskTable } from "../database/schema";
import { canonicalTimeZone } from "./is-time-zone";

// Task timestamps are UTC without a PostgreSQL zone. Only calendar-aware
// callers opt into comparing the selected day at the viewer's midnight.
// Legacy timestamps and API clients using instant ranges keep their order.
export function dueDateForQuery(viewerZone?: string) {
  const { dueDate, dueDateTimeZone } = taskTable;
  const zone = viewerZone && canonicalTimeZone(viewerZone);
  if (!zone) return sql<Date | null>`${dueDate}`;
  const selected = sql`(${dueDate} at time zone 'UTC') at time zone ${dueDateTimeZone}`;
  return sql<Date | null>`case when ${dueDateTimeZone} is null then ${dueDate}
    else (date_trunc('day', ${selected}) at time zone ${zone}::text) at time zone 'UTC' end`;
}

export function dueDateConditions(
  after: Date | undefined,
  before: Date | undefined,
  viewerZone?: string,
) {
  const conditions: SQL[] = [];
  const due = dueDateForQuery(viewerZone);
  if (after) conditions.push(gte(due, sql`${after.toISOString()}::timestamp`));
  if (before)
    conditions.push(lte(due, sql`${before.toISOString()}::timestamp`));
  return conditions;
}
