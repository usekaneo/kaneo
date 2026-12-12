import { and, eq } from "drizzle-orm";
import { HTTPException } from "hono/http-exception";
import db from "../../database";
import {
  labelTable,
  type labelTable as labelTableType,
  projectTable,
  taskTable,
} from "../../database/schema";
import { publishEvent } from "../../events";
import {
  removeLabelFromGitea,
  syncLabelToGitea,
} from "../../plugins/gitea/utils/sync-label-to-gitea";
import {
  removeLabelFromGitHub,
  syncLabelToGitHub,
} from "../../plugins/github/utils/sync-label-to-github";
import {
  removeLabelFromGitlab,
  syncLabelToGitlab,
} from "../../plugins/gitlab/utils/sync-label-to-gitlab";
import { assertProjectAccess } from "../../project-access/assert-project-access";

type LabelRow = typeof labelTableType.$inferSelect;

async function assignLabelToTask(id: string, taskId: string, userId: string) {
  const label = await db.query.labelTable.findFirst({
    where: (label, { eq }) => eq(label.id, id),
  });

  if (!label) {
    throw new HTTPException(404, {
      message: "Label not found",
    });
  }

  if (label.deletionStartedAt)
    throw new HTTPException(409, { message: "This label is being deleted" });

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

  if (!task) {
    throw new HTTPException(404, {
      message: "Task not found",
    });
  }

  if (label.workspaceId && label.workspaceId !== task.workspaceId) {
    throw new HTTPException(400, {
      message: "Label and task must belong to the same workspace",
    });
  }

  await assertProjectAccess(userId, task.projectId);

  if (label.taskId === taskId) {
    return label;
  }

  type InsertionResult = {
    taskLabel: LabelRow;
    inserted: boolean;
    previousTaskId: string | null;
    previousName: string;
  };
  const { taskLabel, inserted, previousTaskId, previousName } =
    await db.transaction<InsertionResult>(async (tx) => {
      const currentLabel = await tx.query.labelTable.findFirst({
        where: (label, { eq }) => eq(label.id, id),
      });

      if (!currentLabel) {
        throw new HTTPException(404, {
          message: "Label not found",
        });
      }

      if (currentLabel.deletionStartedAt)
        throw new HTTPException(409, {
          message: "This label is being deleted",
        });

      if (
        currentLabel.workspaceId &&
        currentLabel.workspaceId !== task.workspaceId
      ) {
        throw new HTTPException(400, {
          message: "Label and task must belong to the same workspace",
        });
      }

      if (currentLabel.taskId === taskId) {
        return {
          taskLabel: currentLabel,
          inserted: false,
          previousTaskId: null,
          previousName: currentLabel.name,
        };
      }

      const previousTaskId = currentLabel.taskId;
      if (previousTaskId) {
        await tx.delete(labelTable).where(eq(labelTable.id, id));
      }

      const [insertedRow] = await tx
        .insert(labelTable)
        .values({
          name: currentLabel.name,
          color: currentLabel.color,
          taskId,
          workspaceId: task.workspaceId,
        })
        .onConflictDoNothing({
          target: [labelTable.taskId, labelTable.name],
        })
        .returning();

      if (insertedRow) {
        return {
          taskLabel: insertedRow,
          inserted: true,
          previousTaskId,
          previousName: currentLabel.name,
        };
      }

      const existing = await tx.query.labelTable.findFirst({
        where: and(
          eq(labelTable.taskId, taskId),
          eq(labelTable.name, currentLabel.name),
        ),
      });

      if (!existing) {
        throw new HTTPException(500, {
          message: "Failed to attach label to task",
        });
      }

      return {
        taskLabel: existing,
        inserted: false,
        previousTaskId,
        previousName: currentLabel.name,
      };
    });

  if (previousTaskId) {
    const previousTask = await db.query.taskTable.findFirst({
      where: eq(taskTable.id, previousTaskId),
      columns: { projectId: true },
    });
    // The label left the previous task: the same event as unassigning it.
    if (previousTask)
      await publishEvent("task.label_unassigned", {
        label: { ...label, name: previousName, taskId: previousTaskId },
        projectId: previousTask.projectId,
        workspaceId: task.workspaceId,
        taskId: previousTaskId,
        userId,
        type: "label_unassigned",
      });
    removeLabelFromGitHub(previousTaskId, previousName).catch((error) => {
      console.error("Failed to remove label from GitHub:", error);
    });
    removeLabelFromGitea(previousTaskId, previousName).catch((error) => {
      console.error("Failed to remove label from Gitea:", error);
    });
    removeLabelFromGitlab(previousTaskId, previousName).catch((error) => {
      console.error("Failed to remove label from GitLab:", error);
    });
  }

  if (!inserted) {
    return taskLabel;
  }

  syncLabelToGitHub(taskId, taskLabel.name, taskLabel.color).catch((error) => {
    console.error("Failed to sync label to GitHub:", error);
  });
  syncLabelToGitea(taskId, taskLabel.name, taskLabel.color).catch((error) => {
    console.error("Failed to sync label to Gitea:", error);
  });
  syncLabelToGitlab(taskId, taskLabel.name, taskLabel.color).catch((error) => {
    console.error("Failed to sync label to GitLab:", error);
  });

  await publishEvent("task.label_assigned", {
    label: taskLabel,
    task,
    projectId: task.projectId,
    workspaceId: task.workspaceId,
    taskId: task.id,
    userId,
    type: "label_assigned",
  });

  return taskLabel;
}

export default assignLabelToTask;
