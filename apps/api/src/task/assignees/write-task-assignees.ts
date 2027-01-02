import { inArray, sql } from "drizzle-orm";
import { taskCoAssigneeTable, taskTable } from "../../database/schema";
import type { DbOrTx } from "../../project-access/db-or-tx";
import { chunk } from "../../import/writer/chunk";

/** Saves everyone after the first assignee of newly inserted tasks. */
export async function insertCoAssignees(
  tx: DbOrTx,
  assigneeIdsByTask: ReadonlyMap<string, readonly string[]>,
) {
  const rows = [...assigneeIdsByTask].flatMap(([taskId, ids]) =>
    ids.slice(1).map((userId, index) => ({
      taskId,
      userId,
      position: index + 1,
    })),
  );
  for (const batch of chunk(rows))
    await tx.insert(taskCoAssigneeTable).values(batch);
}

/** Replaces the assignees of tasks the caller has locked. Returns their new version. */
export async function writeTaskAssignees(
  tx: DbOrTx,
  assigneeIdsByTask: ReadonlyMap<string, readonly string[]>,
): Promise<Date> {
  const updatedAt = new Date();
  const taskIds = [...assigneeIdsByTask.keys()];
  if (taskIds.length === 0) return updatedAt;
  const first = Object.fromEntries(
    [...assigneeIdsByTask].map(([taskId, ids]) => [taskId, ids[0] ?? null]),
  );
  await tx
    .delete(taskCoAssigneeTable)
    .where(inArray(taskCoAssigneeTable.taskId, taskIds));
  // Written even if only co-assignees change: readers use the task's row
  // version to notice edits.
  await tx
    .update(taskTable)
    .set({
      userId: sql`${JSON.stringify(first)}::jsonb ->> ${taskTable.id}`,
      updatedAt,
    })
    .where(inArray(taskTable.id, taskIds));
  await insertCoAssignees(tx, assigneeIdsByTask);
  return updatedAt;
}
