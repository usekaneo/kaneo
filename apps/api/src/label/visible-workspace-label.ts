import { and, eq, exists, isNull, or } from "drizzle-orm";
import db from "../database";
import { labelTable, projectTable, taskTable } from "../database/schema";
import { projectAccessCondition } from "../project-access/project-access-condition";

export function visibleWorkspaceLabel(
  workspaceId: string,
  userId: string,
  definitionsOnly = false,
) {
  const workspace = eq(labelTable.workspaceId, workspaceId);
  const definition = isNull(labelTable.taskId);
  if (definitionsOnly) return and(workspace, definition);

  return and(
    workspace,
    or(
      definition,
      exists(
        db
          .select({ id: taskTable.id })
          .from(taskTable)
          .innerJoin(projectTable, eq(taskTable.projectId, projectTable.id))
          .where(
            and(
              eq(taskTable.id, labelTable.taskId),
              eq(projectTable.workspaceId, workspaceId),
              projectAccessCondition(userId, taskTable.projectId),
            ),
          ),
      ),
    ),
  );
}
