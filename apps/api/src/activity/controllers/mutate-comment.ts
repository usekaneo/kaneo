import { and, eq } from "drizzle-orm";
import { HTTPException } from "hono/http-exception";
import db from "../../database";
import {
  activityTable,
  assetTable,
  projectTable,
  taskTable,
} from "../../database/schema";
import { findInaccessibleProjectIds } from "../../project-access/find-inaccessible-project-ids";
import { lockTaskUpdateAccess } from "../../task/controllers/lock-task-update-access";
import { scheduleOrphanedAssetCleanup } from "../../storage/cleanup-assets";

type Transaction = Parameters<Parameters<typeof db.transaction>[0]>[0];

export async function recordCommentMutation(
  tx: Transaction,
  userId: string,
  id: string,
  content: string | null,
  workspaceId: string,
  validate?: (
    comment:
      | {
          taskId: string;
          projectId: string;
          content: string | null;
          createdAt: Date;
          updatedAt: Date;
        }
      | undefined,
  ) => void,
) {
  const authoredComment = and(
    eq(activityTable.id, id),
    eq(activityTable.userId, userId),
    eq(activityTable.type, "comment"),
  );
  await lockTaskUpdateAccess(tx, workspaceId, userId);
  // Keep the project in this workspace and reject a task that moved while
  // this transaction was waiting for its lock.
  const [project] = await tx
    .select({ id: projectTable.id })
    .from(projectTable)
    .innerJoin(taskTable, eq(taskTable.projectId, projectTable.id))
    .innerJoin(activityTable, eq(activityTable.taskId, taskTable.id))
    .where(and(authoredComment, eq(projectTable.workspaceId, workspaceId)))
    .for("share", { of: projectTable });
  if (!project) {
    validate?.(undefined);
    throw new HTTPException(404, {
      message: "Comment not found or you are not the author",
    });
  }
  if ((await findInaccessibleProjectIds(userId, [project.id], tx)).length) {
    throw new HTTPException(403, {
      message: "You don't have access to this project",
    });
  }
  const [before] = await tx
    .select({
      taskId: taskTable.id,
      projectId: taskTable.projectId,
      content: activityTable.content,
      createdAt: activityTable.createdAt,
      updatedAt: activityTable.updatedAt,
    })
    .from(taskTable)
    .innerJoin(activityTable, eq(activityTable.taskId, taskTable.id))
    .where(and(authoredComment, eq(taskTable.projectId, project.id)))
    .for("update");
  validate?.(before);
  if (!before) {
    throw new HTTPException(404, {
      message: "Comment not found or you are not the author",
    });
  }

  // An activity FK cascades on delete, even if the description still uses
  // this file. Let the same delayed reference check handle attached rows.
  const detached =
    content === null
      ? await tx
          .update(assetTable)
          .set({ activityId: null })
          .where(
            and(
              eq(assetTable.taskId, before.taskId),
              eq(assetTable.activityId, id),
            ),
          )
          .returning({ id: assetTable.id })
      : [];
  const [activity] =
    content === null
      ? await tx.delete(activityTable).where(authoredComment).returning()
      : await tx
          .update(activityTable)
          .set({ content })
          .where(authoredComment)
          .returning();
  if (!activity) {
    throw new HTTPException(404, {
      message: "Comment not found or you are not the author",
    });
  }

  await scheduleOrphanedAssetCleanup(
    tx,
    before.taskId,
    before.content,
    content,
    detached.map((asset) => asset.id),
  );
  return { activity, projectId: before.projectId };
}

export function mutateComment(
  userId: string,
  id: string,
  content: string | null,
  workspaceId: string,
) {
  return db.transaction((tx) =>
    recordCommentMutation(tx, userId, id, content, workspaceId),
  );
}
