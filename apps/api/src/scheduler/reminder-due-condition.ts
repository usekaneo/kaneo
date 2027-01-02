import { and, between, eq, isNotNull, isNull, or, sql } from "drizzle-orm";
import db from "../database";
import { taskTable, userNotificationPreferenceTable } from "../database/schema";
import { taskAssigneeRows } from "../task/assignees/task-assignee-rows";
import {
  DUE_DATE_DURATION_MS,
  MAX_REMINDER_LEAD_MINUTES,
  REMINDER_WINDOW_MINUTES,
} from "./reminder-timing";
import { reminderWindows } from "./reminder-windows";

export async function reminderDueCondition(
  now: Date,
  schedule: "personal" | number,
  integration?: { createdAt: Date; projectId: string },
) {
  const { dueDate, dueDateTimeZone, createdAt } = taskTable;
  const leadTimeMinutes =
    schedule === "personal"
      ? sql`coalesce(${userNotificationPreferenceTable.dueDateReminderLeadTimeMinutes},1440)`
      : schedule;
  const start = new Date(now.getTime() - REMINDER_WINDOW_MINUTES * 60_000);
  const clock = sql`${now.toISOString()}::timestamp`;
  const lead = sql`(${leadTimeMinutes} * interval '1 minute')`;
  const first = sql`${start.toISOString()}::timestamp + ${lead}`;
  const last = sql`${clock} + ${lead}`;
  const created = integration
    ? sql`greatest(${createdAt}, ${integration.createdAt.toISOString()}::timestamp)`
    : sql`${createdAt}`;
  const legacyEnd = sql`${dueDate} + interval '24 hours'`;
  const legacy = and(
    isNull(dueDateTimeZone),
    sql`${dueDate} BETWEEN ${first} - interval '24 hours' AND ${last} - interval '24 hours'`,
    sql`${created} + ${lead} <= ${legacyEnd}`,
    sql`(${lead} = interval '0' OR ${clock} < ${legacyEnd})`,
  );

  // Keep the index bounds even for repeated days. Only collect distinct
  // schedule settings here. Task rows are loaded after applying all cutoffs.
  const earliest = new Date(start.getTime() - 2 * DUE_DATE_DURATION_MS);
  // A lead taken from another table cannot serve as an index bound. Use
  // the preference limits to bound both scans before joining the user.
  const bounds =
    schedule === "personal"
      ? between(
          dueDate,
          earliest,
          new Date(now.getTime() + MAX_REMINDER_LEAD_MINUTES * 60_000),
        )
      : undefined;
  const range = and(
    isNotNull(dueDateTimeZone),
    sql`${dueDate} BETWEEN ${earliest.toISOString()}::timestamp + ${lead} AND ${last}`,
  );
  const query = db
    .selectDistinct({
      zone: dueDateTimeZone,
      minutes: sql<number>`${leadTimeMinutes}::integer`,
    })
    .from(taskTable);
  const scoped =
    schedule !== "personal"
      ? query
      : query
          .innerJoin(
            taskAssigneeRows,
            eq(taskAssigneeRows.taskId, taskTable.id),
          )
          .leftJoin(
            userNotificationPreferenceTable,
            eq(userNotificationPreferenceTable.userId, taskAssigneeRows.userId),
          );
  const schedules = await scoped.where(
    and(
      bounds,
      range,
      integration && eq(taskTable.projectId, integration.projectId),
    ),
  );
  const windows = reminderWindows(now, schedules);
  if (!Object.keys(windows).length) return and(bounds, legacy);

  // Look up just this schedule instead of scanning every other zone/lead
  // combination for each candidate task.
  const key = sql`${dueDateTimeZone} || ':' || ${leadTimeMinutes}::text`;
  const eligible = sql`exists (
    select 1 from jsonb_to_recordset(${JSON.stringify(windows)}::jsonb -> (${key}))
      as w("start" timestamp, "end" timestamp)
    where ${dueDate} >= w."start" and ${dueDate} < w."end"
      and ${created} + ${lead} <= w."end"
  )`;
  return and(bounds, or(legacy, and(range, eligible)));
}
