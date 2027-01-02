import { asc, inArray } from "drizzle-orm";
import type db from "../../database";
import { taskTable } from "../../database/schema";
import { findSubtasksToMove } from "./find-subtasks-to-move";

type Transaction = Parameters<Parameters<typeof db.transaction>[0]>[0];

/** Lock parents and subtasks in ID order, then drop subtasks that changed while waiting. */
export async function lockSubtasksToMove(
  tx: Transaction,
  parentIds: string[],
  status: string,
) {
  const found = await findSubtasksToMove(tx, parentIds, status);
  if (found.length === 0) return [];
  const foundIds = new Set(found.map((task) => task.id));
  await tx
    .select({ id: taskTable.id })
    .from(taskTable)
    .where(inArray(taskTable.id, [...parentIds, ...foundIds]))
    .orderBy(asc(taskTable.id))
    .for("update");
  const current = await findSubtasksToMove(tx, parentIds, status);
  return current.filter((task) => foundIds.has(task.id));
}
