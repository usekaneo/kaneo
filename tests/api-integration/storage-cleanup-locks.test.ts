import { eq, sql } from "drizzle-orm";
import { beforeEach, expect, it, vi } from "vite-plus/test";
import db, { schema } from "../../apps/api/src/database";
import { retryStorageCleanup } from "../../apps/api/src/storage/cleanup-queue";
import { resetTestDatabase } from "./helpers/database";
import {
  createProjectFixture,
  createWorkspaceMember,
} from "./helpers/fixtures";

const storage = vi.hoisted(() => ({ deleteS3Object: vi.fn() }));
vi.mock("../../apps/api/src/storage/s3", () => storage);

const objectKey = "queued-object";
type Transaction = Parameters<Parameters<typeof db.transaction>[0]>[0];

beforeEach(async () => {
  await resetTestDatabase();
  storage.deleteS3Object.mockReset();
  await db.insert(schema.storageCleanupTable).values({ objectKey });
});

// Commit only after cleanup has ranked the key and blocked on our lock.
async function sweepBehind(change: (tx: Transaction) => Promise<void>) {
  let sweep: ReturnType<typeof retryStorageCleanup> | undefined;
  try {
    await db.transaction(async (tx) => {
      await change(tx);
      sweep = retryStorageCleanup();
      await vi.waitFor(
        async () => {
          const waiting = await tx.execute(sql`
            SELECT 1 FROM pg_locks
            WHERE NOT granted AND pg_backend_pid() = ANY(pg_blocking_pids(pid))
          `);
          expect(waiting.rowCount).toBe(1);
        },
        { timeout: 5000 },
      );
    });
  } finally {
    await sweep;
  }
}

it.each(["removed", "verifying", "expired"])(
  "rechecks the queued object after an advisory lock wait (%s)",
  async (state) => {
    await sweepBehind(async (tx) => {
      await tx.execute(sql`
        SELECT pg_advisory_xact_lock(hashtext('storage-object'), hashtext(${objectKey}))
      `);
      if (state === "removed") {
        await tx
          .delete(schema.storageCleanupTable)
          .where(eq(schema.storageCleanupTable.objectKey, objectKey));
      } else {
        await tx.insert(schema.jobLeaseTable).values({
          name: `storage-verification:${objectKey}`,
          owner: "uploader",
          expiresAt:
            state === "expired" ? new Date(0) : new Date(Date.now() + 60_000),
        });
      }
    });

    if (state === "expired")
      expect(storage.deleteS3Object).toHaveBeenCalledExactlyOnceWith(objectKey);
    else expect(storage.deleteS3Object).not.toHaveBeenCalled();
    expect(await db.query.storageCleanupTable.findMany()).toHaveLength(
      state === "verifying" ? 1 : 0,
    );
  },
);

it("sees a project background committed while cleanup waits for an asset deletion", async () => {
  const { workspace, user } = await createWorkspaceMember();
  const { project } = await createProjectFixture({ workspaceId: workspace.id });
  await db.insert(schema.assetTable).values({
    objectKey,
    projectId: project.id,
    workspaceId: workspace.id,
    createdBy: user.id,
    filename: "image.png",
    mimeType: "image/png",
    size: 1,
  });

  await sweepBehind(async (tx) => {
    await tx
      .delete(schema.assetTable)
      .where(eq(schema.assetTable.objectKey, objectKey));
    await tx
      .update(schema.projectTable)
      .set({ backgroundObjectKey: objectKey })
      .where(eq(schema.projectTable.id, project.id));
  });

  expect(storage.deleteS3Object).not.toHaveBeenCalled();
  expect(await db.query.storageCleanupTable.findMany()).toHaveLength(0);
});
