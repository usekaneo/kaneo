import { and, asc, eq, inArray, isNull, ne, or } from "drizzle-orm";
import { HTTPException } from "hono/http-exception";
import { labelTable, projectTable, taskTable } from "../../database/schema";
import { projectAccessCondition } from "../../project-access/project-access-condition";
import { lockLabelDefinition } from "../lock-label-definition";
import { lockLabelTask } from "../lock-label-task";
import { withLabelTransaction } from "../with-label-transaction";

export function bulkTaskLabels(
  tasks: { id: string; projectId: string }[],
  operation: "addLabel" | "removeLabel",
  labelId: string,
  workspaceId: string,
  userId: string,
) {
  return withLabelTransaction(async (tx) => {
    const projects = new Map(tasks.map((task) => [task.id, task.projectId]));
    const taskIds = [...projects.keys()];
    const locked = await tx
      .select({
        id: taskTable.id,
        projectId: taskTable.projectId,
        allowed: projectAccessCondition(userId, taskTable.projectId),
      })
      .from(taskTable)
      .innerJoin(projectTable, eq(projectTable.id, taskTable.projectId))
      .where(
        and(
          inArray(taskTable.id, taskIds),
          eq(projectTable.workspaceId, workspaceId),
        ),
      )
      .orderBy(asc(taskTable.id))
      .for("share");
    if (
      locked.length !== taskIds.length ||
      locked.some((row) => row.projectId !== projects.get(row.id))
    )
      throw new HTTPException(409, {
        message: "Tasks changed projects; retry the operation",
      });
    if (locked.some((row) => !row.allowed))
      throw new HTTPException(403, {
        message: "You don't have access to this project",
      });

    const [label] = await tx
      .select()
      .from(labelTable)
      .where(eq(labelTable.id, labelId))
      .for("share");
    if (!label) throw new HTTPException(404, { message: "Label not found" });
    if (label.workspaceId !== workspaceId)
      throw new HTTPException(400, {
        message: "Label and tasks must belong to the same workspace",
      });
    if (label.taskId)
      await lockLabelTask(tx, label.taskId, userId, workspaceId);
    const workspaceLabelId = label.taskId ? label.workspaceLabelId : label.id;
    if (operation === "removeLabel") {
      // The CLI and pickers send one representative for a label name. Only
      // the explicitly selected, authorized tasks participate in this action.
      const assignments = await tx
        .delete(labelTable)
        .where(
          and(
            eq(labelTable.workspaceId, workspaceId),
            eq(labelTable.name, label.name),
            inArray(labelTable.taskId, taskIds),
          ),
        )
        .returning();
      return { assignments, refreshed: [] };
    }

    const definition = await lockLabelDefinition(tx, label, workspaceId);

    // Keep multi-row inserts below the PostgreSQL parameter limit.
    const inserted: (typeof labelTable.$inferSelect)[] = [];
    for (let start = 0; start < locked.length; start += 500) {
      const rows = await tx
        .insert(labelTable)
        .values(
          locked.slice(start, start + 500).map(({ id }) => ({
            name: definition.name,
            color: definition.color,
            workspaceLabelId,
            workspaceId,
            taskId: id,
          })),
        )
        .onConflictDoNothing({ target: [labelTable.taskId, labelTable.name] })
        .returning();
      inserted.push(...rows);
    }
    // A selected task may already carry a provider copy. As with individual
    // attachment, preserve its ID and do not emit a second assignment event.
    const refreshed = workspaceLabelId
      ? await tx
          .update(labelTable)
          .set({ workspaceLabelId, color: definition.color })
          .where(
            and(
              eq(labelTable.workspaceId, workspaceId),
              eq(labelTable.name, definition.name),
              inArray(labelTable.taskId, taskIds),
              or(
                isNull(labelTable.workspaceLabelId),
                and(
                  eq(labelTable.workspaceLabelId, workspaceLabelId),
                  ne(labelTable.color, definition.color),
                ),
              ),
            ),
          )
          .returning({ taskId: labelTable.taskId })
      : [];
    return { assignments: inserted, refreshed };
  });
}
