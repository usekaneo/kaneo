import { inArray, isNotNull, sql } from "drizzle-orm";
import { QueryBuilder } from "drizzle-orm/pg-core";
import { taskCoAssigneeTable, taskTable } from "../../database/schema";

const query = new QueryBuilder();

/**
 * One row per person on a task, the first assignee at position 0. The
 * co-assignee table comes first because it names the combined columns.
 */
export const taskAssigneeRows = query
  .select({
    taskId: taskCoAssigneeTable.taskId,
    userId: taskCoAssigneeTable.userId,
    position: taskCoAssigneeTable.position,
  })
  .from(taskCoAssigneeTable)
  .unionAll(
    query
      .select({
        taskId: taskTable.id,
        userId: sql<string>`${taskTable.userId}`,
        position: sql<number>`0`,
      })
      .from(taskTable)
      .where(isNotNull(taskTable.userId)),
  )
  .as("task_assignee");

export const assignedToAny = (userIds: string[]) =>
  inArray(
    taskTable.id,
    query
      .select({ taskId: taskAssigneeRows.taskId })
      .from(taskAssigneeRows)
      .where(inArray(taskAssigneeRows.userId, userIds)),
  );

export const hasNoAssignee = sql`not exists (
  select 1 from ${taskAssigneeRows}
  where ${taskAssigneeRows.taskId} = ${taskTable.id}
)`;
