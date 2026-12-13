import { eq, like, sql } from "drizzle-orm";
import { beforeEach, expect, it, vi } from "vite-plus/test";
import createComment from "../../apps/api/src/activity/controllers/create-comment";
import deleteComment from "../../apps/api/src/activity/controllers/delete-comment";
import updateComment from "../../apps/api/src/activity/controllers/update-comment";
import db, { getDatabase, schema } from "../../apps/api/src/database";
import {
  retryStorageCleanup,
  withVerifiedStorageObject,
} from "../../apps/api/src/storage/cleanup-queue";
import { patchTask } from "../../apps/api/src/task/controllers/patch-task";
import updateTask from "../../apps/api/src/task/controllers/update-task";
import updateTaskDescription from "../../apps/api/src/task/controllers/update-task-description";
import { resetTestDatabase } from "./helpers/database";
import {
  createProjectFixture,
  createWorkspaceMember,
} from "./helpers/fixtures";

const storage = vi.hoisted(() => ({ deleteS3Object: vi.fn() }));
vi.mock("../../apps/api/src/storage/s3", () => storage);
vi.mock("../../apps/api/src/events", () => ({ publishEvent: vi.fn() }));

beforeEach(async () => {
  await resetTestDatabase();
  storage.deleteS3Object.mockReset();
});

async function fixture() {
  const { workspace, user } = await createWorkspaceMember();
  const { project } = await createProjectFixture({ workspaceId: workspace.id });
  const url = "/api/asset/diagram1";
  const [task] = await db
    .insert(schema.taskTable)
    .values({
      projectId: project.id,
      title: "Diagram",
      description: `![diagram](${url})`,
      status: "to-do",
      position: 0,
    })
    .returning();
  const [asset] = await db
    .insert(schema.assetTable)
    .values({
      id: "diagram1",
      taskId: task.id,
      projectId: project.id,
      workspaceId: workspace.id,
      objectKey: "diagram.png",
      filename: "diagram.png",
      mimeType: "image/png",
      size: 1,
      createdBy: user.id,
    })
    .returning();
  const [comment] = await db
    .insert(schema.activityTable)
    .values({
      taskId: task.id,
      userId: user.id,
      type: "comment",
      content: "ok",
    })
    .returning();
  const describeTask = (description: string) =>
    updateTaskDescription({ id: task.id, currentUserId: user.id, description });
  const fullEdit = (description: string) =>
    updateTask({
      id: task.id,
      title: task.title,
      status: task.status,
      projectId: task.projectId,
      description,
      priority: task.priority,
      position: task.position,
      currentUserId: user.id,
    });
  const patch = (description: string | null) =>
    patchTask(task.id, workspace.id, user.id, { description });
  return { task, asset, user, comment, url, describeTask, fullEdit, patch };
}

async function endGracePeriod() {
  const expired = await db
    .update(schema.jobLeaseTable)
    .set({ expiresAt: new Date(0) })
    .where(like(schema.jobLeaseTable.name, "storage-orphan:%"))
    .returning();
  expect(expired).toHaveLength(1);
}

async function waitForLockWaiters(count: number) {
  await vi.waitFor(
    async () => {
      const result = await db.execute(sql`
        SELECT count(*)::int AS waiting FROM pg_stat_activity
        WHERE datname = current_database() AND wait_event_type = 'Lock'
      `);
      expect(result.rows[0].waiting).toBe(count);
    },
    { timeout: 5000, interval: 20 },
  );
}

async function raceBehindTaskLock(
  taskId: string,
  first: () => Promise<unknown>,
  second: () => Promise<unknown>,
) {
  const pending: Promise<unknown>[] = [];
  try {
    // Queue both operations behind a third transaction in a known order.
    await db.transaction(async (tx) => {
      await tx
        .select({ id: schema.taskTable.id })
        .from(schema.taskTable)
        .where(eq(schema.taskTable.id, taskId))
        .for("update");
      pending.push(first());
      await waitForLockWaiters(1);
      pending.push(second());
      await waitForLockWaiters(2);
    });
    await Promise.all(pending);
  } finally {
    await Promise.allSettled(pending);
  }
}

for (const path of [
  "description edit",
  "full task edit",
  "task patch",
  "comment edit",
  "new comment",
] as const) {
  async function race(workerFirst: boolean) {
    const { task, asset, user, comment, url, describeTask, fullEdit, patch } =
      await fixture();
    await describeTask("");
    await endGracePeriod();
    const save = {
      "description edit": () => describeTask(url),
      "full task edit": () => fullEdit(url),
      "task patch": () => patch(url),
      "comment edit": () =>
        updateComment(user.id, comment.id, url, asset.workspaceId),
      "new comment": () => createComment(task.id, user.id, url),
    }[path];
    if (workerFirst)
      await raceBehindTaskLock(task.id, retryStorageCleanup, () =>
        expect(save()).rejects.toMatchObject({ status: 400 }),
      );
    else await raceBehindTaskLock(task.id, save, retryStorageCleanup);
    return asset;
  }

  it(`keeps an asset when a ${path} restores it ahead of the worker`, async () => {
    const asset = await race(false);
    expect(await db.query.assetTable.findFirst()).toEqual(asset);
    expect(await db.query.jobLeaseTable.findMany()).toHaveLength(0);
    expect(await db.query.storageCleanupTable.findMany()).toHaveLength(0);
    expect(storage.deleteS3Object).not.toHaveBeenCalled();
  });

  it(`rolls back a ${path} restoring an asset deleted while the save waited`, async () => {
    const asset = await race(true);
    expect(await db.query.taskTable.findFirst()).toMatchObject({
      description: "",
    });
    expect(await db.query.activityTable.findMany()).toEqual([
      expect.objectContaining({ content: "ok" }),
    ]);
    expect(storage.deleteS3Object).toHaveBeenCalledExactlyOnceWith(
      asset.objectKey,
    );
  });
}

it("queues cleanup when PATCH clears the description with null", async () => {
  const { patch, asset } = await fixture();
  await expect(patch(null)).resolves.toMatchObject({ description: null });
  await endGracePeriod();
  await retryStorageCleanup();
  expect(storage.deleteS3Object).toHaveBeenCalledExactlyOnceWith(
    asset.objectKey,
  );
});

it("rechecks the grace period when a second removal commits ahead of a waiting worker", async () => {
  const { task, asset, url, describeTask } = await fixture();
  await describeTask("");
  await endGracePeriod();
  await describeTask(url);
  await raceBehindTaskLock(
    task.id,
    () => describeTask(""),
    retryStorageCleanup,
  );
  expect(await db.query.assetTable.findFirst()).toEqual(asset);
  expect(storage.deleteS3Object).not.toHaveBeenCalled();

  await endGracePeriod();
  await Promise.all([retryStorageCleanup(), retryStorageCleanup()]);
  expect(storage.deleteS3Object).toHaveBeenCalledExactlyOnceWith(
    asset.objectKey,
  );
});

it("gives a full task edit a grace period and retries only confirmed orphans", async () => {
  const { asset, url, fullEdit } = await fixture();
  await fullEdit(`${url}suffix`);
  await retryStorageCleanup();
  expect(await db.query.assetTable.findFirst()).toEqual(asset);
  expect(storage.deleteS3Object).not.toHaveBeenCalled();

  await endGracePeriod();
  storage.deleteS3Object.mockRejectedValueOnce(new Error("offline"));
  expect(await retryStorageCleanup()).toEqual({ degraded: true });
  expect(await db.query.assetTable.findFirst()).toBeUndefined();
  expect(await db.query.storageCleanupTable.findFirst()).toMatchObject({
    objectKey: asset.objectKey,
  });
  expect(await retryStorageCleanup()).toEqual({ degraded: false });
  expect(storage.deleteS3Object).toHaveBeenCalledTimes(2);
  expect(await db.query.storageCleanupTable.findMany()).toHaveLength(0);

  await db
    .update(schema.jobLeaseTable)
    .set({ expiresAt: new Date(0) })
    .where(like(schema.jobLeaseTable.name, "storage-removed:%"));
  await retryStorageCleanup();
  expect(await db.query.jobLeaseTable.findMany()).toHaveLength(0);
});

it.each(["edit", "delete"])(
  "checks other references after a comment %s, including cascade-linked assets",
  async (operation) => {
    const { asset, user, comment, url, describeTask } = await fixture();
    await updateComment(user.id, comment.id, url, asset.workspaceId);
    await db
      .update(schema.assetTable)
      .set({ activityId: comment.id })
      .where(eq(schema.assetTable.id, asset.id));
    if (operation === "edit")
      await updateComment(user.id, comment.id, "", asset.workspaceId);
    else await deleteComment(user.id, comment.id, asset.workspaceId);
    await endGracePeriod();
    await retryStorageCleanup();
    expect(await db.query.assetTable.findFirst()).toMatchObject({
      id: asset.id,
    });
    expect(storage.deleteS3Object).not.toHaveBeenCalled();

    await describeTask("");
    await endGracePeriod();
    await retryStorageCleanup();
    expect(await db.query.assetTable.findFirst()).toBeUndefined();
    expect(storage.deleteS3Object).toHaveBeenCalledExactlyOnceWith(
      asset.objectKey,
    );
  },
);

it("keeps a legacy comment reference and ignores a different task's asset", async () => {
  const { task, user, asset, url, describeTask } = await fixture();
  await db.insert(schema.commentTable).values({
    taskId: task.id,
    userId: user.id,
    content: `<img src="${url}">`,
  });
  const [other] = await db
    .insert(schema.taskTable)
    .values({ projectId: task.projectId, title: "Other", number: 2 })
    .returning();
  await db.insert(schema.assetTable).values({
    ...asset,
    id: "other1",
    objectKey: "other.png",
    taskId: other.id,
  });
  await describeTask(`${url} /api/asset/other1`);
  await describeTask("");
  await endGracePeriod();
  await retryStorageCleanup();
  expect(await db.query.assetTable.findMany()).toHaveLength(2);
  expect(storage.deleteS3Object).not.toHaveBeenCalled();
});

it("does not apply an old removal to a different asset at the same key", async () => {
  const { asset, describeTask } = await fixture();
  await describeTask("");
  await endGracePeriod();
  await db.delete(schema.assetTable).where(eq(schema.assetTable.id, asset.id));
  const replacement = { ...asset, id: "replacement" };
  await db.insert(schema.assetTable).values(replacement);
  await retryStorageCleanup();
  expect(await db.query.assetTable.findFirst()).toEqual(replacement);
  expect(await db.query.jobLeaseTable.findMany()).toHaveLength(0);
  expect(await db.query.storageCleanupTable.findMany()).toHaveLength(0);
  expect(storage.deleteS3Object).not.toHaveBeenCalled();
});

it("respects a verification in progress and cancels stale cleanup after re-finalization", async () => {
  const { asset, describeTask } = await fixture();
  await describeTask("");
  await endGracePeriod();
  await withVerifiedStorageObject(
    asset.objectKey,
    async () => {
      await retryStorageCleanup();
      expect(await db.query.assetTable.findFirst()).toEqual(asset);
    },
    async () => undefined,
  );
  await retryStorageCleanup();
  expect(await db.query.assetTable.findFirst()).toEqual(asset);
  expect(await db.query.jobLeaseTable.findMany()).toHaveLength(0);
  expect(storage.deleteS3Object).not.toHaveBeenCalled();
});

it.each(["new", "renewed"])(
  "keeps a %s removal when upload verification finishes later",
  async (initial) => {
    const { asset, describeTask, url } = await fixture();
    if (initial === "renewed") {
      await describeTask("");
      await endGracePeriod();
      await describeTask(url);
    }
    await withVerifiedStorageObject(
      asset.objectKey,
      async () => {
        await describeTask("");
      },
      async () => undefined,
    );
    await retryStorageCleanup();
    expect(storage.deleteS3Object).not.toHaveBeenCalled();
    await endGracePeriod();
    await retryStorageCleanup();
    expect(storage.deleteS3Object).toHaveBeenCalledExactlyOnceWith(
      asset.objectKey,
    );
  },
);

it("processes queued deletions when one orphan check fails", async () => {
  const { asset, describeTask } = await fixture();
  await describeTask("");
  await endGracePeriod();
  await db
    .insert(schema.storageCleanupTable)
    .values({ objectKey: "unrelated.png" });
  const errors = vi.spyOn(console, "error").mockImplementation(() => {});
  const transaction = vi
    .spyOn(getDatabase(), "transaction")
    .mockRejectedValueOnce(new Error("private-path.png"));
  try {
    expect(await retryStorageCleanup()).toEqual({ degraded: true });
    expect(storage.deleteS3Object).toHaveBeenCalledExactlyOnceWith(
      "unrelated.png",
    );
    expect(await db.query.assetTable.findFirst()).toEqual(asset);
    expect(errors).toHaveBeenCalled();
    expect(JSON.stringify(errors.mock.calls)).not.toContain("private-path.png");
    expect(await retryStorageCleanup()).toEqual({ degraded: false });
    expect(storage.deleteS3Object).toHaveBeenLastCalledWith(asset.objectKey);
  } finally {
    transaction.mockRestore();
    errors.mockRestore();
  }
});
