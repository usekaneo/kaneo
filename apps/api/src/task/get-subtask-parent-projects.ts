import { and, eq, inArray, sql } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import db from "../database";
import { taskRelationTable, taskTable } from "../database/schema";
import type { TaskReadDatabase } from "./bounded-read";

/** Find boards whose counters depend on a child, including other projects. */
export async function getSubtaskParentProjects(taskIds: string[]) {
  if (taskIds.length === 0) return [];
  return db
    .selectDistinct({ projectId: taskTable.projectId })
    .from(taskRelationTable)
    .innerJoin(taskTable, eq(taskRelationTable.sourceTaskId, taskTable.id))
    .where(
      and(
        sql`${taskRelationTable.targetTaskId} = ANY(${sql.param(taskIds)}::text[])`,
        eq(taskRelationTable.relationType, "subtask"),
      ),
    );
}

/** Deleted relations are gone by broadcast time; either task may still exist. */
export async function getRelationTaskProject(taskId: string) {
  return db
    .select({ projectId: taskTable.projectId })
    .from(taskTable)
    .where(eq(taskTable.id, taskId));
}

export async function getSubtaskChildProjects(parentId: string) {
  return db
    .selectDistinct({ projectId: taskTable.projectId })
    .from(taskRelationTable)
    .innerJoin(taskTable, eq(taskRelationTable.targetTaskId, taskTable.id))
    .where(
      and(
        eq(taskRelationTable.sourceTaskId, parentId),
        eq(taskRelationTable.relationType, "subtask"),
      ),
    );
}

export async function getSubtaskChildren(
  parentIds: string[],
  database: Pick<TaskReadDatabase, "selectDistinct"> = db,
) {
  if (parentIds.length === 0) return [];
  return database
    .selectDistinct({ id: taskTable.id, projectId: taskTable.projectId })
    .from(taskRelationTable)
    .innerJoin(taskTable, eq(taskRelationTable.targetTaskId, taskTable.id))
    .where(
      and(
        inArray(taskRelationTable.sourceTaskId, parentIds),
        eq(taskRelationTable.relationType, "subtask"),
      ),
    );
}

export async function getProjectSubtaskChildProjects(projectId: string) {
  const parent = alias(taskTable, "parent");
  return db
    .selectDistinct({ projectId: taskTable.projectId })
    .from(taskRelationTable)
    .innerJoin(parent, eq(taskRelationTable.sourceTaskId, parent.id))
    .innerJoin(taskTable, eq(taskRelationTable.targetTaskId, taskTable.id))
    .where(
      and(
        eq(parent.projectId, projectId),
        eq(taskRelationTable.relationType, "subtask"),
      ),
    );
}

/** Find affected parent boards before a project cascade or column change. */
export async function getProjectSubtaskParentProjects(
  projectId: string,
  status?: string,
) {
  const child = alias(taskTable, "child");
  return db
    .selectDistinct({ projectId: taskTable.projectId })
    .from(taskRelationTable)
    .innerJoin(taskTable, eq(taskRelationTable.sourceTaskId, taskTable.id))
    .innerJoin(child, eq(taskRelationTable.targetTaskId, child.id))
    .where(
      and(
        eq(child.projectId, projectId),
        status === undefined ? undefined : eq(child.status, status),
        eq(taskRelationTable.relationType, "subtask"),
      ),
    );
}
