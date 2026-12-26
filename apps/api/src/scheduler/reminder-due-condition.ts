import { type SQL, sql } from "drizzle-orm";
import { taskTable } from "../database/schema";
import {
  DUE_DATE_DURATION_MS,
  REMINDER_WINDOW_MINUTES,
} from "./reminder-timing";

export function reminderDueCondition(now: Date, leadTimeMinutes: SQL | number) {
  // Keep the range on the indexed timestamp. A due instant can be anywhere
  // in its local day, including a day repeated by a time-zone change. The
  // scheduler checks the exact midnight and creation cutoffs in one place.
  const windowStart = now.getTime() - REMINDER_WINDOW_MINUTES * 60_000;
  const earliest = new Date(windowStart - 2 * DUE_DATE_DURATION_MS);
  const lead = sql`(${leadTimeMinutes} * interval '1 minute')`;
  return sql`${taskTable.dueDate} BETWEEN ${earliest.toISOString()}::timestamp + ${lead}
    AND ${now.toISOString()}::timestamp + ${lead}`;
}
