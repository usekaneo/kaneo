import { and, eq, inArray, like } from "drizzle-orm";
import db from "../database";
import {
  activityTable,
  assetTable,
  commentTable,
  taskTable,
} from "../database/schema";
import { queueStorageCleanup } from "./cleanup-queue";
import { deleteS3Object } from "./s3";

const ASSET_URL_PATTERN = /\/api\/asset\/([a-z0-9]+)/gi;

type CleanupTransaction = Parameters<Parameters<typeof db.transaction>[0]>[0];

export function extractAssetIds(
  content: string | null | undefined,
): Set<string> {
  const ids = new Set<string>();
  if (!content) return ids;

  ASSET_URL_PATTERN.lastIndex = 0;
  for (
    let match = ASSET_URL_PATTERN.exec(content);
    match !== null;
    match = ASSET_URL_PATTERN.exec(content)
  ) {
    if (match[1]) ids.add(match[1]);
  }

  return ids;
}

export function contentReferencesAsset(
  content: string | null | undefined,
  assetId: string,
): boolean {
  return extractAssetIds(content).has(assetId);
}

export interface AssetCleanupScope {
  taskId: string;
}

/**
 * Check whether an asset ID is still referenced in any content belonging to
 * the same task (description, comments, or activity comments).
 */
async function isAssetReferencedElsewhere(
  tx: CleanupTransaction,
  assetId: string,
  taskId: string,
): Promise<boolean> {
  const pattern = `%/api/asset/${assetId}%`;

  const [taskRef] = await tx
    .select({ description: taskTable.description })
    .from(taskTable)
    .where(and(eq(taskTable.id, taskId), like(taskTable.description, pattern)))
    .limit(1);

  if (contentReferencesAsset(taskRef?.description, assetId)) return true;

  const commentRefs = await tx
    .select({ content: commentTable.content })
    .from(commentTable)
    .where(
      and(eq(commentTable.taskId, taskId), like(commentTable.content, pattern)),
    );

  if (commentRefs.some((ref) => contentReferencesAsset(ref.content, assetId))) {
    return true;
  }

  const activityRefs = await tx
    .select({ content: activityTable.content })
    .from(activityTable)
    .where(
      and(
        eq(activityTable.taskId, taskId),
        like(activityTable.content, pattern),
      ),
    );

  if (
    activityRefs.some((ref) => contentReferencesAsset(ref.content, assetId))
  ) {
    return true;
  }

  return false;
}

/**
 * Drop the asset rows a content edit orphaned and hand their object keys to
 * the storage cleanup queue. Runs inside the caller's transaction, so the
 * reference check and the row deletion happen at the same point in time and
 * the object itself is deleted later by the queue, never from the request.
 */
export async function deleteOrphanedAssets(
  tx: CleanupTransaction,
  oldContent: string | null | undefined,
  newContent: string | null | undefined,
  scope: AssetCleanupScope,
): Promise<void> {
  const newIds = extractAssetIds(newContent);
  const removedIds = [...extractAssetIds(oldContent)].filter(
    (id) => !newIds.has(id),
  );
  if (removedIds.length === 0) return;

  const assets = await tx
    .select({ id: assetTable.id, objectKey: assetTable.objectKey })
    .from(assetTable)
    .where(
      and(
        inArray(assetTable.id, removedIds),
        eq(assetTable.taskId, scope.taskId),
      ),
    )
    .for("update");

  const orphaned = [];
  for (const asset of assets) {
    if (await isAssetReferencedElsewhere(tx, asset.id, scope.taskId)) continue;
    orphaned.push(asset);
  }
  if (orphaned.length === 0) return;

  await queueStorageCleanup(
    tx,
    orphaned.map((asset) => asset.objectKey),
  );
  await tx.delete(assetTable).where(
    inArray(
      assetTable.id,
      orphaned.map((asset) => asset.id),
    ),
  );
}

/**
 * Same cleanup for callers that already committed their edit. The task row
 * lock is what keeps a concurrent edit of the same task from re-adding an
 * asset between the reference check and the row deletion.
 */
export async function runOrphanedAssetCleanup(
  oldContent: string | null | undefined,
  newContent: string | null | undefined,
  scope: AssetCleanupScope,
): Promise<void> {
  const newIds = extractAssetIds(newContent);
  const touched = [...extractAssetIds(oldContent)].some(
    (id) => !newIds.has(id),
  );
  if (!touched) return;

  await db.transaction(async (tx) => {
    const [task] = await tx
      .select({ id: taskTable.id })
      .from(taskTable)
      .where(eq(taskTable.id, scope.taskId))
      .for("update");
    if (!task) return;
    await deleteOrphanedAssets(tx, oldContent, newContent, scope);
  });
}

export async function getTaskAssetKeys(taskId: string): Promise<string[]> {
  const assets = await db
    .select({ objectKey: assetTable.objectKey })
    .from(assetTable)
    .where(eq(assetTable.taskId, taskId));

  return assets.map((a) => a.objectKey);
}

export async function deleteS3Keys(
  keys: string[],
): Promise<PromiseSettledResult<void>[]> {
  const deleteResults = await Promise.allSettled(
    keys.map((key) => deleteS3Object(key)),
  );

  const failedDeletions = keys
    .map((key, index) => ({ key, result: deleteResults[index] }))
    .filter(
      (
        deletion,
      ): deletion is {
        key: string;
        result: PromiseRejectedResult;
      } => deletion.result?.status === "rejected",
    );

  if (failedDeletions.length > 0) {
    console.error(
      "Failed to delete S3 objects",
      failedDeletions.map(({ key, result }) => ({
        key,
        reason: result.reason,
      })),
    );
  }

  return deleteResults;
}
