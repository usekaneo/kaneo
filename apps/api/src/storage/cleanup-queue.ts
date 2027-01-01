import { randomUUID } from "node:crypto";
import { HTTPException } from "hono/http-exception";
import { and, eq, exists, gt, notExists, or, sql } from "drizzle-orm";
import db from "../database";
import {
  assetTable,
  jobLeaseTable,
  projectTable,
  storageCleanupTable,
} from "../database/schema";
import {
  deleteOrphanedAsset,
  orphanLeaseName,
  pendingOrphanedAssets,
} from "./cleanup-assets";
import { deleteS3Object } from "./s3";

type Transaction = Parameters<Parameters<typeof db.transaction>[0]>[0];

export async function queueStorageCleanup(
  tx: Pick<typeof db, "insert">,
  keys: string[],
) {
  const uniqueKeys = [...new Set(keys)];
  if (!uniqueKeys.length) return;
  for (let offset = 0; offset < uniqueKeys.length; offset += 500)
    await tx
      .insert(storageCleanupTable)
      .values(
        uniqueKeys
          .slice(offset, offset + 500)
          .map((objectKey) => ({ objectKey })),
      )
      .onConflictDoNothing();
}

// A late finalize must not bring a deleted upload back before its sweep.
export async function isQueuedForCleanup(tx: Transaction, objectKey: string) {
  const queued = await tx.query.storageCleanupTable.findFirst({
    where: eq(storageCleanupTable.objectKey, objectKey),
  });
  return queued !== undefined;
}

function activeVerification(tx: Transaction, objectKey: string) {
  return tx
    .select({ name: jobLeaseTable.name })
    .from(jobLeaseTable)
    .where(
      and(
        eq(jobLeaseTable.name, `storage-verification:${objectKey}`),
        gt(jobLeaseTable.expiresAt, new Date()),
      ),
    );
}

export async function retryStorageCleanup(): Promise<{ degraded: boolean }> {
  let degraded = false;
  const candidates = await pendingOrphanedAssets().catch(() => {
    degraded = true;
    console.error("Could not load orphaned attachments");
    return [];
  });
  for (const candidate of candidates) {
    try {
      await withStorageObject(candidate.objectKey, async (tx) => {
        const [verifying] = await activeVerification(tx, candidate.objectKey);
        if (verifying) return;
        if (await deleteOrphanedAsset(tx, candidate))
          await queueStorageCleanup(tx, [candidate.objectKey]);
      });
    } catch {
      // The transaction rolled back. Retry this lease on the next sweep.
      degraded = true;
      console.error("Could not check orphaned attachment");
    }
  }

  const ranked = db
    .select({
      objectKey: storageCleanupTable.objectKey,
      lastAttemptAt: storageCleanupTable.lastAttemptAt,
      rank: sql<number>`row_number() over (partition by ${storageCleanupTable.lastAttemptAt} is null order by coalesce(${storageCleanupTable.lastAttemptAt}, ${storageCleanupTable.createdAt}), ${storageCleanupTable.objectKey})`.as(
        "cleanup_rank",
      ),
    })
    .from(storageCleanupTable)
    .as("ranked_cleanup");
  const pending = await db
    .select()
    .from(ranked)
    .orderBy(ranked.rank, ranked.lastAttemptAt, ranked.objectKey)
    .limit(100);
  for (const item of pending) {
    await withStorageObject(item.objectKey, async (tx) => {
      const asset = tx
        .select({ id: assetTable.id })
        .from(assetTable)
        .where(eq(assetTable.objectKey, storageCleanupTable.objectKey))
        .for("key share");
      const [queued] = await tx
        .select({ hasAsset: exists(asset) })
        .from(storageCleanupTable)
        .where(
          and(
            eq(storageCleanupTable.objectKey, item.objectKey),
            notExists(activeVerification(tx, item.objectKey)),
          ),
        );
      if (!queued) return;

      // Background updates can bypass the object lock. Take a fresh snapshot
      // after any wait for the asset row.
      const [background] = await tx
        .select({ id: projectTable.id })
        .from(projectTable)
        .where(eq(projectTable.backgroundObjectKey, item.objectKey))
        .for("key share");
      if (queued.hasAsset || background) {
        await tx
          .delete(storageCleanupTable)
          .where(eq(storageCleanupTable.objectKey, item.objectKey));
        return;
      }
      try {
        await deleteS3Object(item.objectKey);
        await tx
          .delete(storageCleanupTable)
          .where(eq(storageCleanupTable.objectKey, item.objectKey));
      } catch (error) {
        degraded = true;
        // Provider identifiers diagnose failures without exposing uploaded paths.
        const failure = error as {
          name?: string;
          code?: string;
          $metadata?: { httpStatusCode?: number };
        } | null;
        console.error("Storage cleanup failed", {
          name: failure?.name,
          code: failure?.code,
          status: failure?.$metadata?.httpStatusCode,
        });
        await tx
          .update(storageCleanupTable)
          .set({ lastAttemptAt: new Date() })
          .where(eq(storageCleanupTable.objectKey, item.objectKey));
      }
    });
  }
  return { degraded };
}

// Serialize reference changes, verification leases and deletion for this object only.
export async function withStorageObject<T>(
  objectKey: string,
  apply: (tx: Transaction) => Promise<T>,
): Promise<T> {
  return db.transaction(async (tx) => {
    await tx.execute(
      sql`SELECT pg_advisory_xact_lock(hashtext('storage-object'), hashtext(${objectKey}))`,
    );
    return apply(tx);
  });
}

// A durable lease protects the object while verification runs without a pooled connection.
export async function withVerifiedStorageObject<Verified, Result>(
  objectKey: string,
  verify: () => Promise<Verified>,
  apply: (tx: Transaction, verified: Verified) => Promise<Result>,
  // Repeats the caller's checks under the object lock of both passes. A result
  // is a completed retry: no HEAD, no write, and the orphan lease stays.
  findCompleted?: (
    tx: Transaction,
    lock: "share" | "update",
  ) => Promise<{ result: Result } | undefined>,
): Promise<Result> {
  const name = `storage-verification:${objectKey}`;
  const owner = randomUUID();
  const orphanName = orphanLeaseName(objectKey);
  const claim = await withStorageObject(objectKey, async (tx) => {
    const completed = await findCompleted?.(tx, "share");
    if (completed) return { completed };
    const current = await tx.query.jobLeaseTable.findFirst({
      where: eq(jobLeaseTable.name, name),
    });
    if (current && current.expiresAt > new Date())
      throw new HTTPException(503, {
        message: "Upload verification is already in progress.",
      });
    await tx
      .insert(jobLeaseTable)
      .values({ name, owner, expiresAt: new Date(Date.now() + 60_000) })
      .onConflictDoUpdate({
        target: jobLeaseTable.name,
        set: { owner, expiresAt: new Date(Date.now() + 60_000) },
      });
    // A concurrent edit can renew the same lease for the same asset. The
    // PostgreSQL row version distinguishes even renewals with identical dates.
    const [lease] = await tx
      .select({ owner: jobLeaseTable.owner, version: sql<string>`xmin::text` })
      .from(jobLeaseTable)
      .where(eq(jobLeaseTable.name, orphanName));
    return { lease };
  });
  if (claim.completed) return claim.completed.result;
  const original = claim.lease;
  try {
    const verified = await verify();
    return await withStorageObject(objectKey, async (tx) => {
      const lease = await tx.query.jobLeaseTable.findFirst({
        where: eq(jobLeaseTable.name, name),
      });
      if (lease?.owner !== owner || lease.expiresAt <= new Date())
        throw new HTTPException(503, {
          message: "Upload verification expired; retry the upload.",
        });
      const completed = await findCompleted?.(tx, "update");
      if (completed) return completed.result;
      const result = await apply(tx, verified);
      await tx
        .delete(jobLeaseTable)
        .where(
          or(
            and(eq(jobLeaseTable.name, name), eq(jobLeaseTable.owner, owner)),
            original &&
              and(
                eq(jobLeaseTable.name, orphanName),
                eq(jobLeaseTable.owner, original.owner),
                sql`xmin::text = ${original.version}`,
              ),
          ),
        );
      return result;
    });
  } finally {
    await db
      .delete(jobLeaseTable)
      .where(and(eq(jobLeaseTable.name, name), eq(jobLeaseTable.owner, owner)));
  }
}
