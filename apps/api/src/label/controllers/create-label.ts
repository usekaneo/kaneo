import { and, eq } from "drizzle-orm";
import { HTTPException } from "hono/http-exception";
import db from "../../database";
import { labelTable, projectTable, taskTable } from "../../database/schema";
import { publishEvent } from "../../events";
import { syncLabelToGitea } from "../../plugins/gitea/utils/sync-label-to-gitea";
import { syncLabelToGitHub } from "../../plugins/github/utils/sync-label-to-github";
import { syncLabelToGitlab } from "../../plugins/gitlab/utils/sync-label-to-gitlab";
import { assertProjectAccess } from "../../project-access/assert-project-access";
import { ensureWorkspaceLabel } from "../ensure-workspace-label";
import { retryLabelTransaction } from "../retry-label-transaction";

const labelsChangedConcurrently = () =>
  new HTTPException(409, {
    message: "Labels changed concurrently; retry the request",
  });

async function createLabel(
  name: string,
  color: string,
  taskId: string | undefined,
  workspaceId: string,
  userId: string,
) {
  if (!taskId) return ensureWorkspaceLabel(db, name, color, workspaceId);

  const [task] = await db
    .select({
      id: taskTable.id,
      projectId: taskTable.projectId,
      workspaceId: projectTable.workspaceId,
    })
    .from(taskTable)
    .innerJoin(projectTable, eq(taskTable.projectId, projectTable.id))
    .where(eq(taskTable.id, taskId))
    .limit(1);

  if (!task || task.workspaceId !== workspaceId) {
    throw new HTTPException(404, {
      message: "Task not found",
    });
  }

  await assertProjectAccess(userId, task.projectId);

  const { label, inserted } = await retryLabelTransaction(
    () =>
      db.transaction(async (tx) => {
        const workspaceLabel = await ensureWorkspaceLabel(
          tx,
          name,
          color,
          workspaceId,
        );

        const [inserted] = await tx
          .insert(labelTable)
          .values({
            name,
            color: workspaceLabel.color,
            taskId,
            workspaceId,
          })
          .onConflictDoNothing({
            target: [labelTable.taskId, labelTable.name],
          })
          .returning();
        if (inserted) return { label: inserted, inserted: true };

        const existing = await tx.query.labelTable.findFirst({
          where: and(eq(labelTable.taskId, taskId), eq(labelTable.name, name)),
        });
        if (!existing) throw labelsChangedConcurrently();
        return { label: existing, inserted: false };
      }),
    labelsChangedConcurrently,
  );

  if (inserted) {
    syncLabelToGitHub(taskId, label.name, label.color).catch((error) => {
      console.error("Failed to sync label to GitHub:", error);
    });
    syncLabelToGitea(taskId, label.name, label.color).catch((error) => {
      console.error("Failed to sync label to Gitea:", error);
    });
    syncLabelToGitlab(taskId, label.name, label.color).catch((error) => {
      console.error("Failed to sync label to GitLab:", error);
    });

    await publishEvent("task.label_created", {
      projectId: task.projectId,
      taskId: task.id,
      userId,
      type: "label_created",
    });
  }

  return label;
}

export default createLabel;
