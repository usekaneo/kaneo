import { and, eq, inArray, isNull, or } from "drizzle-orm";
import { labelTable } from "../database/schema";
import { labelConflict, type LabelTransaction } from "./with-label-transaction";

export async function copyTaskLabels(
  tx: LabelTransaction,
  sourceTaskId: string,
  taskId: string,
  workspaceId: string,
) {
  const labels = await tx
    .select({
      name: labelTable.name,
      color: labelTable.color,
      workspaceLabelId: labelTable.workspaceLabelId,
    })
    .from(labelTable)
    .where(
      and(
        eq(labelTable.taskId, sourceTaskId),
        eq(labelTable.workspaceId, workspaceId),
      ),
    );
  if (!labels.length) return;
  const ids: string[] = [];
  const independentNames: string[] = [];
  for (const { workspaceLabelId, name } of labels) {
    if (workspaceLabelId === null) independentNames.push(name);
    else ids.push(workspaceLabelId);
  }
  const definitions = await tx
    .select({
      id: labelTable.id,
      name: labelTable.name,
      color: labelTable.color,
      deletionStartedAt: labelTable.deletionStartedAt,
    })
    .from(labelTable)
    .where(
      and(
        eq(labelTable.workspaceId, workspaceId),
        isNull(labelTable.taskId),
        or(
          inArray(labelTable.id, ids),
          inArray(labelTable.name, independentNames),
        ),
      ),
    )
    .for("share");
  const catalog = new Map(definitions.map((label) => [label.id, label]));
  const reserved = new Set(
    definitions
      .filter((label) => label.deletionStartedAt)
      .map((label) => label.name),
  );
  const copies = labels.flatMap((assignment) => {
    // A pending deletion reserves the name even for task-only assignments.
    // Never adopt a provider assignment into a same-name workspace label.
    if (assignment.workspaceLabelId === null)
      return reserved.has(assignment.name) ? [] : [assignment];
    const definition = catalog.get(assignment.workspaceLabelId);
    if (!definition || definition.deletionStartedAt) return [];
    return [{ ...assignment, name: definition.name, color: definition.color }];
  });
  if (!copies.length) return;
  const inserted = await tx
    .insert(labelTable)
    .values(copies.map((label) => ({ ...label, taskId, workspaceId })))
    .onConflictDoNothing({ target: [labelTable.taskId, labelTable.name] });
  if (inserted.rowCount !== copies.length) throw labelConflict();
}
