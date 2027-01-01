import { and, eq } from "drizzle-orm";
import { HTTPException } from "hono/http-exception";
import { writeComment } from "../../activity/controllers/write-comment";
import db from "../../database";
import { assetTable, jobLeaseTable, taskTable } from "../../database/schema";
import { publishEvent } from "../../events";
import {
  markAssetRemoved,
  orphanLeaseName,
  retireObjectKey,
} from "../../storage/cleanup-assets";
import {
  queueStorageCleanup,
  withStorageObject,
} from "../../storage/cleanup-queue";
import {
  publishTaskMutation,
  recordTaskMutation,
} from "../../task/controllers/task-mutation-effects";
import { removeAttachmentEmbeds } from "../attachment-markup";
import { serializeAttachment } from "../serialize-attachment";
import { findAssetReferences } from "./find-asset-references";
import {
  type AttachmentAccess,
  lockAttachment,
  lockTaskAttachmentScope,
  type Transaction,
} from "./lock-task-attachment-scope";

// Works out every edit first, so that any blocker leaves everything unchanged.
async function planRemoval(
  tx: Transaction,
  taskId: string,
  assetId: string,
  userId: string,
  apiUrl: string,
) {
  const references = await findAssetReferences(tx, taskId, assetId, userId);
  const blockedBy = (location: string) =>
    new HTTPException(409, {
      message: `The attachment is referenced by ${location} in a way that cannot be removed. Edit it there first.`,
    });
  const [blocker] = references.blocked;
  if (blocker) throw blockedBy(blocker);
  const without = (content: string, location: string) => {
    const next = removeAttachmentEmbeds(content, assetId, apiUrl);
    if (next === null) throw blockedBy(location);
    return next;
  };
  return {
    description:
      references.description === undefined
        ? undefined
        : without(references.description, "the task description"),
    comments: references.comments.map(({ id, content }) => {
      const next = without(content, `comment ${id}`);
      return { id, before: content, content: next.trim() ? next : null };
    }),
  };
}

export async function deleteTaskAttachment(
  access: AttachmentAccess,
  attachmentId: string,
  apiUrl: string,
) {
  const { userId, workspaceId, taskId } = access;
  const key = await db.transaction(async (tx) => {
    const scope = await lockTaskAttachmentScope(tx, access, {
      action: "update",
      lock: "share",
    });
    return (await lockAttachment(tx, scope, attachmentId, "share")).objectKey;
  });

  const removed = await withStorageObject(key, async (tx) => {
    const scope = await lockTaskAttachmentScope(tx, access, {
      action: "update",
      lock: "update",
    });
    const asset = await lockAttachment(tx, scope, attachmentId, "update");
    // Its new file is under another object lock. Change nothing.
    if (asset.objectKey !== key)
      throw new HTTPException(409, {
        message: "The attachment changed. Try again.",
      });
    const plan = await planRemoval(tx, taskId, asset.id, userId, apiUrl);

    let mutation: Parameters<typeof publishTaskMutation> | undefined;
    if (plan.description !== undefined) {
      const [before] = await tx
        .select()
        .from(taskTable)
        .where(eq(taskTable.id, taskId));
      if (!before) throw new HTTPException(404, { message: "Task not found" });
      const changes = { description: plan.description };
      const [after] = await tx
        .update(taskTable)
        .set(changes)
        .where(eq(taskTable.id, taskId))
        .returning();
      if (!after) throw new HTTPException(404, { message: "Task not found" });
      await recordTaskMutation(tx, before, changes, userId);
      mutation = [
        before,
        after,
        userId,
        { workspaceId, fields: ["description"] },
      ];
    }
    const comments = [];
    for (const comment of plan.comments)
      comments.push({
        deleted: comment.content === null,
        activity: await writeComment(tx, { ...comment, userId, taskId }),
      });

    await tx.delete(assetTable).where(eq(assetTable.id, asset.id));
    await markAssetRemoved(tx, taskId, asset.id);
    await tx
      .delete(jobLeaseTable)
      .where(
        and(
          eq(jobLeaseTable.name, orphanLeaseName(key)),
          eq(jobLeaseTable.owner, asset.id),
        ),
      );
    await queueStorageCleanup(tx, [key]);
    await retireObjectKey(tx, key, asset.id);
    return { asset, mutation, comments, projectId: scope.projectId };
  });

  if (removed.mutation) await publishTaskMutation(...removed.mutation);
  for (const { activity, deleted } of removed.comments)
    await publishEvent(deleted ? "comment.deleted" : "comment.updated", {
      ...activity,
      projectId: removed.projectId,
      userId,
    });

  const ids = (deleted: boolean) =>
    removed.comments
      .filter((comment) => comment.deleted === deleted)
      .map((comment) => comment.activity.id);
  return {
    attachment: serializeAttachment(removed.asset, apiUrl),
    descriptionChanged: removed.mutation !== undefined,
    updatedCommentIds: ids(false),
    deletedCommentIds: ids(true),
  };
}
