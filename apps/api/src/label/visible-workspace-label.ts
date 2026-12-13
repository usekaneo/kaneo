import { and, eq, exists, isNull, or } from "drizzle-orm";
import db from "../database";
import { labelTable, projectTable, taskTable } from "../database/schema";
import { projectAccessCondition } from "../project-access/project-access-condition";

export function visibleWorkspaceLabel(workspaceId: string, userId: string) {
  return and(
    eq(labelTable.workspaceId, workspaceId),
    or(
      isNull(labelTable.taskId),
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
