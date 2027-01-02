import { and, eq, inArray, not } from "drizzle-orm";
import createActivities from "../activity/controllers/create-activities";
import { schema } from "../database";
import { unassignedActivity } from "../task/assignees/assignee-activities";
import { removeAssigneesWhere } from "../task/assignees/remove-assignees-where";
import type { DbOrTx } from "./db-or-tx";
import { projectAccessCondition } from "./project-access-condition";

export async function unassignInaccessibleTasks(
  database: DbOrTx,
  change: { workspaceId: string; userId: string; actorId: string },
): Promise<{ id: string; projectId: string }[]> {
  const unassigned = await removeAssigneesWhere(
    database,
    (userId) => eq(userId, change.userId),
    inArray(
      schema.taskTable.projectId,
      database
        .select({ id: schema.projectTable.id })
        .from(schema.projectTable)
        .where(
          and(
            eq(schema.projectTable.workspaceId, change.workspaceId),
            not(projectAccessCondition(change.userId, schema.projectTable.id)),
          ),
        ),
    ),
  );

  await createActivities(
    unassigned.map((person) =>
      unassignedActivity(person.taskId, change.actorId, person),
    ),
    database,
  );

  return unassigned.map(({ taskId, projectId }) => ({ id: taskId, projectId }));
}
