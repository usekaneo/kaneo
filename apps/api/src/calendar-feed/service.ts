import { randomBytes } from "node:crypto";
import { setImmediate } from "node:timers/promises";
import {
  and,
  asc,
  eq,
  exists,
  gt,
  isNotNull,
  or,
  type SQLWrapper,
  sql,
} from "drizzle-orm";
import { HTTPException } from "hono/http-exception";
import db from "../database";
import {
  calendarFeedTable,
  labelTable,
  projectTable,
  taskTable,
} from "../database/schema";
import { boundedTaskRead } from "../task/bounded-read";
import {
  calendarAssignmentFilter,
  calendarLabelId,
  resolveCalendarLabels,
} from "./labels";
import { workspaceIsActive } from "../workspace/archive/active-workspace-sql";
import { type CalendarTask, streamCalendar } from "./ical";

export const CALENDAR_TASK_BATCH_SIZE = 50;
export const CALENDAR_DESCRIPTION_CHARACTERS = 4096;
const CALENDAR_TITLE_CHARACTERS = 1024;

// Limit text in PostgreSQL so oversized descriptions never enter API memory.
function excerpt(column: SQLWrapper, characters: number) {
  return sql<string>`case when char_length(${column}) > ${characters}
    then left(${column}, ${characters}) || '…'
    else ${column} end`;
}

function feedResponse(feed: typeof calendarFeedTable.$inferSelect) {
  return { ...feed, labelIds: feed.labelIds.map(calendarLabelId) };
}

export async function createCalendarFeed(
  projectId: string,
  workspaceId: string,
  labelIds: string[],
  timeZone: string,
  userId: string,
) {
  return db.transaction(async (tx) => {
    const selectors = await resolveCalendarLabels(
      tx,
      projectId,
      workspaceId,
      userId,
      labelIds,
    );
    const [feed] = await tx
      .insert(calendarFeedTable)
      .values({
        projectId,
        labelIds: selectors,
        timeZone,
        token: randomBytes(32).toString("hex"),
      })
      .returning();
    if (!feed) throw new Error("Calendar feed was not created");
    return feedResponse(feed);
  });
}

export async function listCalendarFeeds(projectId: string) {
  const feeds = await db
    .select()
    .from(calendarFeedTable)
    .where(eq(calendarFeedTable.projectId, projectId))
    .orderBy(asc(calendarFeedTable.createdAt), asc(calendarFeedTable.id));
  return feeds.map(feedResponse);
}

export async function revokeCalendarFeed(projectId: string, id: string) {
  const [feed] = await db
    .delete(calendarFeedTable)
    .where(
      and(
        eq(calendarFeedTable.projectId, projectId),
        eq(calendarFeedTable.id, id),
      ),
    )
    .returning({ id: calendarFeedTable.id });
  if (!feed)
    throw new HTTPException(404, { message: "Calendar feed not found" });
  return { success: true };
}

export async function getCalendarFeed(token: string) {
  const [record] = await db
    .select({
      feed: calendarFeedTable,
      project: {
        id: projectTable.id,
        workspaceId: projectTable.workspaceId,
        name: excerpt(projectTable.name, CALENDAR_TITLE_CHARACTERS),
      },
    })
    .from(calendarFeedTable)
    .innerJoin(projectTable, eq(projectTable.id, calendarFeedTable.projectId))
    .where(
      and(
        eq(calendarFeedTable.token, token),
        // Subscriptions pause while the workspace is archived.
        workspaceIsActive(projectTable.workspaceId),
      ),
    );
  if (!record)
    throw new HTTPException(404, { message: "Calendar feed not found" });
  const { feed, project } = record;
  const assignmentFilter = feed.labelIds.length
    ? calendarAssignmentFilter(feed.labelIds, project.id, project.workspaceId)
    : undefined;
  async function* tasks(): AsyncGenerator<CalendarTask> {
    let after: string | undefined;
    while (true) {
      const page: CalendarTask[] = await boundedTaskRead((tx) =>
        tx
          .select({
            id: taskTable.id,
            title: excerpt(taskTable.title, CALENDAR_TITLE_CHARACTERS),
            description: excerpt(
              taskTable.description,
              CALENDAR_DESCRIPTION_CHARACTERS,
            ),
            startDate: taskTable.startDate,
            dueDate: taskTable.dueDate,
            dueDateTimeZone: taskTable.dueDateTimeZone,
            createdAt: taskTable.createdAt,
            updatedAt: taskTable.updatedAt,
          })
          .from(taskTable)
          .where(
            and(
              eq(taskTable.projectId, project.id),
              after ? gt(taskTable.id, after) : undefined,
              or(isNotNull(taskTable.startDate), isNotNull(taskTable.dueDate)),
              feed.labelIds.length
                ? exists(
                    tx
                      .select({ id: labelTable.id })
                      .from(labelTable)
                      .where(
                        and(
                          eq(labelTable.taskId, taskTable.id),
                          eq(labelTable.workspaceId, project.workspaceId),
                          assignmentFilter,
                        ),
                      ),
                  )
                : undefined,
            ),
          )
          .orderBy(asc(taskTable.id))
          .limit(CALENDAR_TASK_BATCH_SIZE),
      );
      yield* page;
      const last = page.at(-1);
      if (!last || page.length < CALENDAR_TASK_BATCH_SIZE) return;
      after = last.id;
      // Let pending requests run even when the subscriber consumes immediately.
      await setImmediate();
    }
  }
  return streamCalendar({
    name: project.name,
    timeZone: feed.timeZone,
    tasks: tasks(),
  });
}
