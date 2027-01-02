import { and, eq, inArray } from "drizzle-orm";
import { HTTPException } from "hono/http-exception";
import type db from "../../database";
import { assetTable, projectTable, taskTable } from "../../database/schema";
import { findInaccessibleProjectIds } from "../../project-access/find-inaccessible-project-ids";
import { lockTaskUpdateAccess } from "../../task/controllers/lock-task-update-access";

export type Transaction = Parameters<Parameters<typeof db.transaction>[0]>[0];
export type AttachmentAccess = {
  taskId: string;
  workspaceId: string;
  userId: string;
};
export type AttachmentScope = {
  taskId: string;
  projectId: string;
  workspaceId: string;
};

// Holds the grants and the task's location until the caller's transaction ends.
// A task may have moved since route middleware resolved its workspace.
export async function lockTaskAttachmentScope(
  tx: Transaction,
  { taskId, workspaceId, userId }: AttachmentAccess,
  { action, lock }: { action: "read" | "update"; lock: "share" | "update" },
): Promise<AttachmentScope> {
  await lockTaskUpdateAccess(tx, workspaceId, userId, action);
  const [project] = await tx
    .select({ id: projectTable.id })
    .from(projectTable)
    .innerJoin(taskTable, eq(taskTable.projectId, projectTable.id))
    .where(
      and(eq(taskTable.id, taskId), eq(projectTable.workspaceId, workspaceId)),
    )
    .for("share", { of: projectTable });
  if (!project) throw new HTTPException(404, { message: "Task not found" });
  if ((await findInaccessibleProjectIds(userId, [project.id], tx)).length) {
    throw new HTTPException(403, {
      message: "You don't have access to this project",
    });
  }
  const [task] = await tx
    .select({ id: taskTable.id })
    .from(taskTable)
    .where(and(eq(taskTable.id, taskId), eq(taskTable.projectId, project.id)))
    .for(lock);
  if (!task) {
    throw new HTTPException(409, {
      message: "Task changed projects. Try again.",
    });
  }
  return { taskId, workspaceId, projectId: project.id };
}

export const scopedAttachments = (scope: AttachmentScope) =>
  and(
    eq(assetTable.workspaceId, scope.workspaceId),
    eq(assetTable.projectId, scope.projectId),
    eq(assetTable.taskId, scope.taskId),
    inArray(assetTable.surface, ["description", "comment"]),
  );

export async function lockAttachment(
  tx: Transaction,
  scope: AttachmentScope,
  attachmentId: string,
  lock: "share" | "update",
) {
  const [asset] = await tx
    .select()
    .from(assetTable)
    .where(and(eq(assetTable.id, attachmentId), scopedAttachments(scope)))
    .for(lock);
  if (!asset) throw new HTTPException(404, { message: "Attachment not found" });
  return asset;
}
