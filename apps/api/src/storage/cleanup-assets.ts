import { and, eq, gt, ilike, like, lte, sql } from "drizzle-orm";
import { HTTPException } from "hono/http-exception";
import db from "../database";
import {
  activityTable,
  assetTable,
  commentTable,
  jobLeaseTable,
  taskTable,
} from "../database/schema";

type Transaction = Parameters<Parameters<typeof db.transaction>[0]>[0];

const ASSET_URL_PATTERN = /\/api\/asset\/([a-z0-9]+)/gi;
const ORPHAN_LEASE_PREFIX = "storage-orphan:";
const REMOVED_LEASE_PREFIX = "storage-removed:";
const RETIRED_LEASE_PREFIX = "storage-retired:";
// Replacement keys name the version they replace, so only these can be replayed.
const UPLOAD_KEY =
  /(^|\/)workspace\/[^/]+\/project\/[^/]+\/task\/[^/]+\/(comments|descriptions)\/(embed\/)?[^/]+$/;
const utcNow = sql`timezone('UTC', clock_timestamp())`;
const nextCleanup = sql`${utcNow} + interval '5 minutes'`;
// SigV4 caps a presigned URL at seven days, whatever TTL signed it.
const retiredUntil = sql`${utcNow} + interval '7 days'`;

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

export function orphanLeaseName(objectKey: string) {
  return `${ORPHAN_LEASE_PREFIX}${objectKey}`;
}

// The queue entry goes once the object is deleted, but a still valid PUT can
// recreate it. The marker keeps the key from being finalized as a new upload.
export async function retireObjectKey(
  tx: Transaction,
  objectKey: string,
  assetId: string,
) {
  if (!UPLOAD_KEY.test(objectKey)) return;
  await tx
    .insert(jobLeaseTable)
    .values({
      name: `${RETIRED_LEASE_PREFIX}${objectKey}`,
      owner: assetId,
      expiresAt: retiredUntil,
    })
    .onConflictDoUpdate({
      target: jobLeaseTable.name,
      set: { owner: assetId, expiresAt: retiredUntil },
    });
}

// One statement, so the marker to queue handoff cannot fall between two reads.
export async function isRetiredKey(tx: Transaction, objectKey: string) {
  const result = await tx.execute(sql`
    SELECT EXISTS (SELECT 1 FROM storage_cleanup WHERE object_key = ${objectKey})
      OR EXISTS (SELECT 1 FROM job_lease WHERE name = ${`${RETIRED_LEASE_PREFIX}${objectKey}`})
      AS retired
  `);
  return result.rows[0]?.retired === true;
}

export async function markAssetRemoved(
  tx: Transaction,
  taskId: string,
  assetId: string,
) {
  await tx.insert(jobLeaseTable).values({
    name: `${REMOVED_LEASE_PREFIX}${assetId}`,
    owner: taskId,
    expiresAt: nextCleanup,
  });
}

// A writer queued behind the worker can acquire the task only after the asset
// is gone. Reject just those newly added links known to have lost that race.
export async function assertAssetsAvailable(
  tx: Transaction,
  taskId: string,
  addedIds: string[],
) {
  if (!addedIds.length) return;
  const names = addedIds.map((id) => `${REMOVED_LEASE_PREFIX}${id}`);
  const [removed] = await tx
    .select({ name: jobLeaseTable.name })
    .from(jobLeaseTable)
    .where(
      and(
        sql`${jobLeaseTable.name} = ANY(${sql.param(names)}::text[])`,
        eq(jobLeaseTable.owner, taskId),
        gt(jobLeaseTable.expiresAt, utcNow),
      ),
    )
    .limit(1);
  if (removed)
    throw new HTTPException(400, {
      message: "An attachment was removed. Upload it again before saving.",
    });
}

// Keep the asset readable for at least one cleanup interval. The lease belongs
// to this asset ID, so a replacement at the same key cannot inherit deletion.
export async function scheduleOrphanedAssetCleanup(
  tx: Transaction,
  taskId: string,
  oldContent: string | null | undefined,
  newContent: string | null,
  detachedIds: string[] = [],
) {
  const removed = extractAssetIds(oldContent);
  const current = extractAssetIds(newContent);
  await assertAssetsAvailable(
    tx,
    taskId,
    [...current].filter((id) => !removed.has(id)),
  );
  for (const id of detachedIds) removed.add(id);
  for (const id of current) removed.delete(id);
  if (!removed.size) return;

  await tx.execute(sql`
    INSERT INTO job_lease (name, owner, expires_at)
    SELECT ${ORPHAN_LEASE_PREFIX} || object_key, id, ${nextCleanup}
    FROM asset
    WHERE task_id = ${taskId} AND id = ANY(${sql.param([...removed])}::text[])
    ON CONFLICT (name) DO UPDATE
    SET owner = excluded.owner, expires_at = excluded.expires_at
  `);
}

export async function pendingOrphanedAssets() {
  await db
    .delete(jobLeaseTable)
    .where(
      and(
        like(jobLeaseTable.name, `${REMOVED_LEASE_PREFIX}%`),
        lte(jobLeaseTable.expiresAt, utcNow),
      ),
    );
  // Delete each expired marker's object once more, to catch a late PUT.
  await db.execute(sql`
    WITH expired AS (
      DELETE FROM job_lease
      WHERE name LIKE ${`${RETIRED_LEASE_PREFIX}%`} AND expires_at <= ${utcNow}
      RETURNING name
    )
    INSERT INTO storage_cleanup (object_key)
    SELECT substr(name, ${RETIRED_LEASE_PREFIX.length + 1}::int) FROM expired
    ON CONFLICT DO NOTHING
  `);
  const leases = await db
    .select({ name: jobLeaseTable.name, assetId: jobLeaseTable.owner })
    .from(jobLeaseTable)
    .where(
      and(
        like(jobLeaseTable.name, `${ORPHAN_LEASE_PREFIX}%`),
        lte(jobLeaseTable.expiresAt, utcNow),
      ),
    )
    .orderBy(jobLeaseTable.expiresAt, jobLeaseTable.name)
    .limit(100);
  return leases.map(({ name, assetId }) => ({
    objectKey: name.slice(ORPHAN_LEASE_PREFIX.length),
    assetId,
  }));
}

// The caller holds the storage object lock. Serialize the final reference
// check with description and comment edits, then release the task before S3.
export async function deleteOrphanedAsset(
  tx: Transaction,
  { assetId, objectKey }: { assetId: string; objectKey: string },
) {
  const [task] = await tx
    .select({ id: taskTable.id, description: taskTable.description })
    .from(taskTable)
    .innerJoin(assetTable, eq(assetTable.taskId, taskTable.id))
    .where(and(eq(assetTable.id, assetId), eq(assetTable.objectKey, objectKey)))
    .for("update", { of: taskTable });

  // An edit may have renewed the grace period while we waited for the task.
  const [claimed] = await tx
    .delete(jobLeaseTable)
    .where(
      and(
        eq(jobLeaseTable.name, orphanLeaseName(objectKey)),
        eq(jobLeaseTable.owner, assetId),
        lte(jobLeaseTable.expiresAt, utcNow),
      ),
    )
    .returning({ owner: jobLeaseTable.owner });
  if (!claimed || !task || contentReferencesAsset(task.description, assetId))
    return false;

  const pattern = `%/api/asset/${assetId}%`;
  for (const table of [commentTable, activityTable]) {
    const references = await tx
      .select({ content: table.content })
      .from(table)
      .where(and(eq(table.taskId, task.id), ilike(table.content, pattern)));
    if (references.some((ref) => contentReferencesAsset(ref.content, assetId)))
      return false;
  }

  const [deleted] = await tx
    .delete(assetTable)
    .where(
      and(
        eq(assetTable.id, assetId),
        eq(assetTable.taskId, task.id),
        eq(assetTable.objectKey, objectKey),
      ),
    )
    .returning({ id: assetTable.id });
  if (!deleted) return false;
  await markAssetRemoved(tx, task.id, assetId);
  await retireObjectKey(tx, objectKey, assetId);
  return true;
}
