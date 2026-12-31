import { and, eq, isNull } from "drizzle-orm";
import { HTTPException } from "hono/http-exception";
import { labelTable } from "../database/schema";
import { labelConflict, type LabelTransaction } from "./with-label-transaction";

export async function ensureWorkspaceLabel(
  tx: LabelTransaction,
  name: string,
  color: string,
  workspaceId: string,
) {
  const [created] = await tx
    .insert(labelTable)
    .values({ name, color, workspaceId })
    .onConflictDoNothing({
      target: [labelTable.workspaceId, labelTable.name],
      where: isNull(labelTable.taskId),
    })
    .returning();
  if (created) return { definition: created, created: true };

  // A rename, recolor or deletion must see our assignment in its cascade.
  const [definition] = await tx
    .select()
    .from(labelTable)
    .where(
      and(
        eq(labelTable.workspaceId, workspaceId),
        eq(labelTable.name, name),
        isNull(labelTable.taskId),
      ),
    )
    .for("share");
  if (!definition) throw labelConflict();
  if (definition.deletionStartedAt)
    throw new HTTPException(409, { message: "This label is being deleted" });
  return { definition, created: false };
}
