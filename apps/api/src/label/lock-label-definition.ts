import { and, eq, isNull } from "drizzle-orm";
import { HTTPException } from "hono/http-exception";
import { labelTable } from "../database/schema";
import { labelConflict, type LabelTransaction } from "./with-label-transaction";

// A caller may select a copy instead of the workspace entry itself. Lock its
// definition too so the new assignment cannot escape an in-progress deletion.
export async function lockLabelDefinition(
  tx: LabelTransaction,
  label: typeof labelTable.$inferSelect,
  workspaceId: string,
) {
  const [definition] = label.workspaceLabelId
    ? await tx
        .select()
        .from(labelTable)
        .where(
          and(
            eq(labelTable.id, label.workspaceLabelId),
            eq(labelTable.workspaceId, workspaceId),
            isNull(labelTable.taskId),
          ),
        )
        .for("share")
    : [label];
  if (!definition || definition.name !== label.name) throw labelConflict();
  if (definition.deletionStartedAt)
    throw new HTTPException(409, { message: "This label is being deleted" });
  return definition;
}
