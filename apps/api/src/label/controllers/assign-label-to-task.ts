import { eq } from "drizzle-orm";
import { HTTPException } from "hono/http-exception";
import { labelTable } from "../../database/schema";
import { publishEvent } from "../../events";
import { removeLabelFromGitea } from "../../plugins/gitea/utils/sync-label-to-gitea";
import { removeLabelFromGitHub } from "../../plugins/github/utils/sync-label-to-github";
import { removeLabelFromGitlab } from "../../plugins/gitlab/utils/sync-label-to-gitlab";
import { insertTaskLabel } from "../insert-task-label";
import { lockLabelDefinition } from "../lock-label-definition";
import { lockLabelTask } from "../lock-label-task";
import { syncNewTaskLabel } from "../sync-new-task-label";
import { withLabelTransaction } from "../with-label-transaction";

async function assignLabelToTask(
  id: string,
  taskId: string,
  userId: string,
  authorizedWorkspaceId?: string,
) {
  const { task, previous, label, inserted, recolored } =
    await withLabelTransaction(async (tx) => {
      const task = await lockLabelTask(tx, taskId, userId);
      const [label] = await tx
        .select()
        .from(labelTable)
        .where(eq(labelTable.id, id))
        .for("share");
      if (
        !label ||
        (authorizedWorkspaceId !== undefined &&
          label.workspaceId !== authorizedWorkspaceId)
      )
        throw new HTTPException(404, { message: "Label not found" });
      if (label.workspaceId !== task.workspaceId)
        throw new HTTPException(400, {
          message: "Label and task must belong to the same workspace",
        });
      const definition = await lockLabelDefinition(tx, label, task.workspaceId);
      if (label.taskId === task.id)
        return {
          task,
          previous: null,
          label,
          inserted: false,
          recolored: false,
        };

      const previous = label.taskId
        ? await lockLabelTask(tx, label.taskId, userId, task.workspaceId)
        : null;
      if (previous) await tx.delete(labelTable).where(eq(labelTable.id, id));
      const assignment = await insertTaskLabel(tx, task, definition, true);
      return { task, previous, ...assignment };
    });

  if (previous) {
    await publishEvent("task.labels_updated", {
      projectId: previous.projectId,
      taskId: previous.id,
    });
    for (const remove of [
      removeLabelFromGitHub,
      removeLabelFromGitea,
      removeLabelFromGitlab,
    ])
      remove(previous.id, label.name).catch(() => {
        console.error(
          "Failed to synchronize a label removal with an external provider",
        );
      });
  }
  if (inserted) {
    syncNewTaskLabel(taskId, label);
    await publishEvent("task.label_assigned", {
      label,
      task,
      projectId: task.projectId,
      taskId: task.id,
      userId,
      type: "label_assigned",
    });
  } else if (recolored) {
    await publishEvent("task.labels_updated", {
      projectId: task.projectId,
      taskId: task.id,
    });
  }
  return label;
}

export default assignLabelToTask;
