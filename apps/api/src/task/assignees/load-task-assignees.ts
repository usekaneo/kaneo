import { asc, eq, inArray } from "drizzle-orm";
import type db from "../../database";
import { userTable } from "../../database/schema";
import { taskAssigneeRows } from "./task-assignee-rows";

export type TaskAssignee = { id: string; name: string; image: string | null };

/** Everyone assigned to each task, in the order they were assigned. */
export async function loadTaskAssignees(
  database: Pick<typeof db, "select">,
  taskIds: string[],
): Promise<Map<string, TaskAssignee[]>> {
  const byTask = new Map<string, TaskAssignee[]>();
  if (taskIds.length === 0) return byTask;
  const rows = await database
    .select({
      taskId: taskAssigneeRows.taskId,
      id: userTable.id,
      name: userTable.name,
      image: userTable.image,
    })
    .from(taskAssigneeRows)
    .innerJoin(userTable, eq(userTable.id, taskAssigneeRows.userId))
    .where(inArray(taskAssigneeRows.taskId, taskIds))
    .orderBy(asc(taskAssigneeRows.position), asc(userTable.id));
  for (const { taskId, ...assignee } of rows) {
    const assignees = byTask.get(taskId) ?? [];
    // An older client can make a co-assignee the first assignee as well.
    if (assignees.some(({ id }) => id === assignee.id)) continue;
    assignees.push(assignee);
    byTask.set(taskId, assignees);
  }
  return byTask;
}
