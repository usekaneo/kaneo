import { publishEvent } from "../../events";
import { ensureWorkspaceLabel } from "../ensure-workspace-label";
import { insertTaskLabel } from "../insert-task-label";
import { lockLabelTask } from "../lock-label-task";
import { syncNewTaskLabel } from "../sync-new-task-label";
import { withLabelTransaction } from "../with-label-transaction";

async function createLabel(
  name: string,
  color: string,
  taskId: string | undefined,
  workspaceId: string,
  userId: string,
  canUpdateLabel: boolean,
) {
  const { task, label, created, inserted, recolored } =
    await withLabelTransaction(async (tx) => {
      const task = taskId
        ? await lockLabelTask(tx, taskId, userId, workspaceId)
        : null;
      const { definition, created } = await ensureWorkspaceLabel(
        tx,
        name,
        color,
        workspaceId,
      );
      if (!task)
        return {
          task,
          label: definition,
          created,
          inserted: false,
          recolored: false,
        };
      const assignment = await insertTaskLabel(
        tx,
        task,
        definition,
        canUpdateLabel,
      );
      return { task, created, ...assignment };
    });

  if (created) await publishEvent("workspace.labels_updated", { workspaceId });
  if (task && inserted) {
    syncNewTaskLabel(task.id, label);
    await publishEvent("task.label_created", {
      projectId: task.projectId,
      taskId: task.id,
      userId,
      type: "label_created",
    });
  } else if (task && recolored) {
    await publishEvent("task.labels_updated", {
      projectId: task.projectId,
      taskId: task.id,
    });
  }
  return label;
}

export default createLabel;
