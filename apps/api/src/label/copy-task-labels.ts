import { and, eq, inArray, isNull } from "drizzle-orm";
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
  const ids = labels.flatMap(({ workspaceLabelId }) =>
    workspaceLabelId ? [workspaceLabelId] : [],
  );
  if (ids.length) {
    const definitions = await tx
      .select({
        id: labelTable.id,
        name: labelTable.name,
        color: labelTable.color,
      })
      .from(labelTable)
      .where(
        and(
          inArray(labelTable.id, ids),
          eq(labelTable.workspaceId, workspaceId),
          isNull(labelTable.taskId),
          isNull(labelTable.deletionStartedAt),
        ),
      )
      .for("share");
    const catalog = new Map(definitions.map((label) => [label.id, label]));
    for (const assignment of labels) {
      if (!assignment.workspaceLabelId) continue;
      const definition = catalog.get(assignment.workspaceLabelId);
      if (!definition || definition.name !== assignment.name)
        throw labelConflict();
      assignment.color = definition.color;
    }
  }
  await tx
    .insert(labelTable)
    .values(labels.map((label) => ({ ...label, taskId, workspaceId })));
}
