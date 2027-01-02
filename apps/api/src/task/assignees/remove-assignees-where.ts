import { and, asc, eq, exists, inArray, type SQL, sql } from "drizzle-orm";
import {
  taskCoAssigneeTable,
  taskTable,
  userTable,
} from "../../database/schema";
import type { DbOrTx } from "../../project-access/db-or-tx";
import { taskAssigneeRows } from "./task-assignee-rows";

export type RemovedAssignee = {
  taskId: string;
  projectId: string;
  id: string;
  name: string;
};

/**
 * Removes the matching people from the matching tasks without loading the
 * tasks, as a project or an account can have more of them than fit in one
 * list of bind parameters. The next person in line becomes the first assignee.
 */
export async function removeAssigneesWhere(
  tx: DbOrTx,
  leaves: (userId: typeof userTable.id) => SQL | undefined,
  taskCondition?: SQL,
): Promise<RemovedAssignee[]> {
  const leavingIds = tx
    .select({ id: userTable.id })
    .from(userTable)
    .where(leaves(userTable.id));
  const affected = and(
    taskCondition,
    inArray(
      taskTable.id,
      tx
        .select({ taskId: taskAssigneeRows.taskId })
        .from(taskAssigneeRows)
        .where(inArray(taskAssigneeRows.userId, leavingIds)),
    ),
  );

  await tx
    .select({ id: taskTable.id })
    .from(taskTable)
    .where(affected)
    .orderBy(asc(taskTable.id))
    .for("update");
  const removed = await tx
    .select({
      taskId: taskTable.id,
      projectId: taskTable.projectId,
      id: userTable.id,
      name: userTable.name,
    })
    .from(taskAssigneeRows)
    .innerJoin(taskTable, eq(taskTable.id, taskAssigneeRows.taskId))
    .innerJoin(userTable, eq(userTable.id, taskAssigneeRows.userId))
    .where(and(taskCondition, inArray(taskAssigneeRows.userId, leavingIds)))
    .groupBy(taskTable.id, userTable.id);
  if (removed.length === 0) return removed;

  const next = tx
    .select({ userId: taskCoAssigneeTable.userId })
    .from(taskCoAssigneeTable)
    .where(
      and(
        eq(taskCoAssigneeTable.taskId, taskTable.id),
        sql`${taskCoAssigneeTable.userId} not in ${leavingIds}`,
      ),
    )
    .orderBy(asc(taskCoAssigneeTable.position))
    .limit(1);
  await tx
    .update(taskTable)
    .set({
      userId: sql`case when ${taskTable.userId} is null or ${taskTable.userId} in ${leavingIds} then (${next}) else ${taskTable.userId} end`,
    })
    .where(affected);
  await tx
    .delete(taskCoAssigneeTable)
    .where(
      and(
        inArray(taskCoAssigneeTable.userId, leavingIds),
        taskCondition
          ? inArray(
              taskCoAssigneeTable.taskId,
              tx
                .select({ id: taskTable.id })
                .from(taskTable)
                .where(taskCondition),
            )
          : undefined,
      ),
    );
  // The promoted person no longer needs a row of their own.
  await tx.delete(taskCoAssigneeTable).where(
    exists(
      tx
        .select({ id: taskTable.id })
        .from(taskTable)
        .where(
          and(
            taskCondition,
            eq(taskTable.id, taskCoAssigneeTable.taskId),
            eq(taskTable.userId, taskCoAssigneeTable.userId),
          ),
        ),
    ),
  );
  return removed;
}
