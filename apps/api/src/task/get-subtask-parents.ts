import { and, asc, eq, inArray } from "drizzle-orm";
import { projectTable, taskRelationTable, taskTable } from "../database/schema";
import { projectAccessCondition } from "../project-access/project-access-condition";
import type { TaskReadDatabase } from "./bounded-read";

export async function getSubtaskParents(
  db: TaskReadDatabase,
  taskIds: string[],
  workspaceId: string,
  userId: string,
) {
  const parents = new Map<
    string,
    { id: string; title: string; projectId: string }[]
  >();
  if (taskIds.length === 0) return parents;
  const rows = await db
    .select({
      taskId: taskRelationTable.targetTaskId,
      id: taskTable.id,
      title: taskTable.title,
      projectId: taskTable.projectId,
    })
    .from(taskRelationTable)
    .innerJoin(taskTable, eq(taskRelationTable.sourceTaskId, taskTable.id))
    .innerJoin(projectTable, eq(taskTable.projectId, projectTable.id))
    .where(
      and(
        inArray(taskRelationTable.targetTaskId, taskIds),
        eq(taskRelationTable.relationType, "subtask"),
        eq(projectTable.workspaceId, workspaceId),
        projectAccessCondition(userId, projectTable.id),
      ),
    )
    .orderBy(asc(taskTable.id));
  for (const { taskId, ...parent } of rows) {
    const linked = parents.get(taskId) ?? [];
    linked.push(parent);
    parents.set(taskId, linked);
  }
  return parents;
}
