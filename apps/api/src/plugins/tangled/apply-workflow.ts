import { and, eq } from "drizzle-orm";
import {
  columnTable,
  tangledTaskOwnershipTable,
  taskTable,
  workflowRuleTable,
} from "../../database/schema";
import { integrationStatusChange } from "../sync/status-change";
import {
  type TaskBefore,
  recordTaskMutation,
} from "../../task/controllers/task-mutation-effects";
import type { TangledTransaction, TangledConnection } from "./connection";

// The caller holds the task row lock until the transaction commits.
export async function applyTangledWorkflow(
  tx: TangledTransaction,
  connection: TangledConnection,
  task: TaskBefore & { statusRevision: number },
  workspaceId: string,
): Promise<{
  statusChange: ReturnType<typeof integrationStatusChange> | null;
  columnChanged: boolean;
} | null> {
  const [rule] = await tx
    .select({ id: columnTable.id, slug: columnTable.slug })
    .from(workflowRuleTable)
    .innerJoin(
      columnTable,
      and(
        eq(columnTable.id, workflowRuleTable.columnId),
        eq(columnTable.projectId, connection.projectId),
      ),
    )
    .where(
      and(
        eq(workflowRuleTable.projectId, connection.projectId),
        eq(workflowRuleTable.integrationType, "tangled"),
        eq(workflowRuleTable.eventType, "branch_push"),
      ),
    )
    .limit(1);
  if (!rule) return null;
  const ownership = await tx.query.tangledTaskOwnershipTable.findFirst({
    where: eq(tangledTaskOwnershipTable.taskId, task.id),
  });
  // Another Tangled repository of this project may have moved the task before.
  if (ownership && ownership.statusRevision !== task.statusRevision)
    return null;
  const [updated] =
    task.status === rule.slug && task.columnId === rule.id
      ? [task]
      : await tx
          .update(taskTable)
          .set({ status: rule.slug, columnId: rule.id })
          .where(
            and(
              eq(taskTable.id, task.id),
              eq(taskTable.projectId, connection.projectId),
            ),
          )
          .returning();
  if (!updated) throw new Error("Tangled task status could not be updated");
  await tx
    .insert(tangledTaskOwnershipTable)
    .values({
      taskId: task.id,
      integrationId: connection.id,
      statusRevision: updated.statusRevision,
    })
    .onConflictDoUpdate({
      target: tangledTaskOwnershipTable.taskId,
      set: {
        integrationId: connection.id,
        statusRevision: updated.statusRevision,
      },
    });
  const columnChanged = task.columnId !== updated.columnId;
  if (task.status === updated.status)
    return columnChanged ? { statusChange: null, columnChanged } : null;
  await recordTaskMutation(tx, task, { status: updated.status });
  return {
    columnChanged,
    statusChange: integrationStatusChange(
      task,
      updated,
      workspaceId,
      connection.id,
    ),
  };
}
