import { and, eq } from "drizzle-orm";
import { HTTPException } from "hono/http-exception";
import { labelTable } from "../database/schema";
import { labelConflict, type LabelTransaction } from "./with-label-transaction";

export async function insertTaskLabel(
  tx: LabelTransaction,
  task: { id: string; workspaceId: string },
  label: typeof labelTable.$inferSelect,
  canUpdateLabel: boolean,
) {
  const workspaceLabelId = label.taskId ? label.workspaceLabelId : label.id;
  const [inserted] = await tx
    .insert(labelTable)
    .values({
      name: label.name,
      color: label.color,
      taskId: task.id,
      workspaceId: task.workspaceId,
      workspaceLabelId,
    })
    .onConflictDoNothing({ target: [labelTable.taskId, labelTable.name] })
    .returning();

  if (inserted) return { label: inserted, inserted: true, recolored: false };

  const [existing] = await tx
    .select()
    .from(labelTable)
    .where(
      and(
        eq(labelTable.taskId, task.id),
        eq(labelTable.workspaceId, task.workspaceId),
        eq(labelTable.name, label.name),
      ),
    )
    .for("update");
  if (!existing) throw labelConflict();

  // An explicit attachment can adopt this task's own legacy copy. No other
  // same-name provider assignments belong to the new workspace label.
  if (
    !workspaceLabelId ||
    (existing.workspaceLabelId === workspaceLabelId &&
      existing.color === label.color)
  )
    return { label: existing, inserted: false, recolored: false };
  if (
    existing.workspaceLabelId &&
    existing.workspaceLabelId !== workspaceLabelId
  )
    throw labelConflict();
  if (!canUpdateLabel)
    throw new HTTPException(403, {
      message: "Missing label:update permission",
    });
  const [updated] = await tx
    .update(labelTable)
    .set({ workspaceLabelId, color: label.color })
    .where(eq(labelTable.id, existing.id))
    .returning();
  if (!updated) throw labelConflict();
  return {
    label: updated,
    inserted: false,
    recolored: existing.color !== label.color,
  };
}
