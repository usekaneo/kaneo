import { asc, eq } from "drizzle-orm";
import { activityTable, commentTable, taskTable } from "../../database/schema";
import { referencesAsset } from "../attachment-markup";
import { attachmentApiUrl } from "../serialize-attachment";
import type { Transaction } from "./lock-task-attachment-scope";

/**
 * Every place in the owning task that references the asset. Only the caller's
 * own comments can be edited; the rest are reported by location and never read
 * back to the client. The caller's task lock holds off comment edits, which take
 * the task FOR UPDATE, so no comment row is locked here.
 */
export async function findAssetReferences(
  tx: Transaction,
  taskId: string,
  assetId: string,
  userId: string,
) {
  const references = (row: { content: string | null }) =>
    referencesAsset(row.content ?? "", assetId, attachmentApiUrl());
  const [task] = await tx
    .select({ description: taskTable.description })
    .from(taskTable)
    .where(eq(taskTable.id, taskId));
  const description = task?.description ?? "";
  // Every comment, because an encoded URL slips past any filter in SQL.
  const activities = await tx
    .select()
    .from(activityTable)
    .where(eq(activityTable.taskId, taskId))
    .orderBy(asc(activityTable.createdAt), asc(activityTable.id));
  const legacy = await tx
    .select({ id: commentTable.id, content: commentTable.content })
    .from(commentTable)
    .where(eq(commentTable.taskId, taskId));

  const comments: { id: string; content: string }[] = [];
  const blocked: string[] = [];
  for (const row of activities.filter(references)) {
    const editable =
      row.type === "comment" &&
      row.userId === userId &&
      !row.externalUserName &&
      !row.externalUserAvatar &&
      !row.externalSource &&
      !row.externalUrl;
    if (editable) comments.push({ id: row.id, content: row.content as string });
    else
      blocked.push(
        `${row.type === "comment" ? "comment" : "activity"} ${row.id}`,
      );
  }
  for (const row of legacy.filter(references))
    blocked.push(`legacy comment ${row.id}`);

  return {
    description: references({ content: description }) ? description : undefined,
    comments,
    blocked,
  };
}
