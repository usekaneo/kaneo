import { eq, like } from "drizzle-orm";
import {
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vite-plus/test";
import {
  DeleteObjectCommand,
  S3Client,
} from "../../apps/api/node_modules/@aws-sdk/client-s3";
import updateTaskDescription from "../../apps/api/src/task/controllers/update-task-description";
import db, { schema } from "../../apps/api/src/database";
import { publishEvent } from "../../apps/api/src/events";
import {
  retryStorageCleanup,
  withStorageObject,
} from "../../apps/api/src/storage/cleanup-queue";
import { resetTestDatabase } from "./helpers/database";
import {
  assets,
  attachmentFixture,
  type AttachmentFixture,
  comments,
  leases,
  lockWaiters,
  PNG,
  queued,
  stubStorageEnv,
  taskDescription,
  waitForLockWaiters,
} from "./helpers/task-attachment";

vi.mock("../../apps/api/src/events", async (original) => {
  const actual = await original<{ publishEvent: typeof publishEvent }>();
  return { ...actual, publishEvent: vi.fn(actual.publishEvent) };
});

beforeEach(async () => {
  await resetTestDatabase();
  stubStorageEnv();
  vi.mocked(publishEvent).mockClear();
});
afterEach(() => vi.unstubAllEnvs());

const lease = (name: string) =>
  db.query.jobLeaseTable.findFirst({
    where: eq(schema.jobLeaseTable.name, name),
  });

const expire = (prefix: string) =>
  db
    .update(schema.jobLeaseTable)
    .set({ expiresAt: new Date(0) })
    .where(like(schema.jobLeaseTable.name, `${prefix}%`));

/** Removes the embed so the orphan grace period starts, then ends it. */
async function orphan(fixture: AttachmentFixture) {
  await updateTaskDescription({
    id: fixture.task.id,
    currentUserId: fixture.user.id,
    description: "",
  });
}

async function behindTaskLock(
  taskId: string,
  starts: (() => Promise<unknown>)[],
) {
  const pending: Promise<unknown>[] = [];
  await db.transaction(async (tx) => {
    await tx
      .select()
      .from(schema.taskTable)
      .where(eq(schema.taskTable.id, taskId))
      .for("update");
    for (const start of starts) {
      pending.push(start());
      await waitForLockWaiters(pending.length);
    }
  });
  return Promise.all(pending);
}

describe("overlapping attachment writes", () => {
  it("writes once when two finalize calls overlap", async () => {
    const fixture = await attachmentFixture();
    const upload = await fixture.prepare();
    fixture.storage.put(upload.key, PNG);
    const head = fixture.storage.holdHead();
    const reached = head.reached();
    const first = fixture.finalize(upload.key);
    await reached;
    expect((await fixture.finalize(upload.key)).status).toBe(503);
    head.release();
    expect((await first).status).toBe(200);
    const heads = fixture.storage.heads();
    expect((await fixture.finalize(upload.key)).status).toBe(200);
    expect(fixture.storage.heads()).toBe(heads);
    expect(await comments()).toHaveLength(1);
    expect(await assets()).toHaveLength(1);
    expect(
      vi
        .mocked(publishEvent)
        .mock.calls.filter(([name]) => name === "comment.created"),
    ).toHaveLength(1);
  });

  it("keeps a description edit made during verification", async () => {
    const fixture = await attachmentFixture();
    const upload = await fixture.prepare(PNG, "description");
    fixture.storage.put(upload.key, PNG);
    const head = fixture.storage.holdHead();
    const reached = head.reached();
    const pending = fixture.finalize(upload.key, { placement: "description" });
    await reached;
    await updateTaskDescription({
      id: fixture.task.id,
      currentUserId: fixture.user.id,
      description: "Edited meanwhile",
    });
    head.release();
    expect((await pending).status).toBe(200);
    expect(await taskDescription(fixture.task.id)).toMatch(
      /^Edited meanwhile\n\n!\[shot\]/,
    );
  });

  it("gives two replacements of one version one winner", async () => {
    const fixture = await attachmentFixture();
    const { attachment } = await fixture.attach();
    const uploads = [
      await fixture.prepareReplacement(attachment.id),
      await fixture.prepareReplacement(attachment.id),
    ];
    for (const upload of uploads) fixture.storage.put(upload.key, PNG);
    const head = fixture.storage.holdHead();
    const reached = head.reached(2);
    const pending = uploads.map((upload) =>
      fixture.replace(attachment.id, upload.key),
    );
    await reached;
    head.release();
    const statuses = (await Promise.all(pending)).map((r) => r.status);
    expect(statuses.sort()).toEqual([200, 409]);
    expect(await queued()).toHaveLength(1);
  });

  it("prepares a replacement without locking any comment", async () => {
    const fixture = await attachmentFixture();
    const { attachment } = await fixture.attach();
    let prepared: Promise<Response> | undefined;
    let settled = false;
    let waited = false;
    await db.transaction(async (tx) => {
      await tx.select().from(schema.activityTable).for("update");
      prepared = fixture
        .request("PUT", `${fixture.base}/${attachment.id}/upload`, PNG)
        .finally(() => {
          settled = true;
        });
      await vi.waitFor(
        async () => {
          if (!settled) expect(await lockWaiters()).toBeGreaterThan(0);
        },
        { timeout: 5000, interval: 20 },
      );
      waited = !settled;
    });
    const response = await prepared!;
    expect({ waited, status: response.status }).toEqual({
      waited: false,
      status: 200,
    });
  });

  it("does not delete the file a replacement wrote while it waited", async () => {
    const fixture = await attachmentFixture();
    const { attachment, key } = await fixture.attach();
    const upload = await fixture.prepareReplacement(attachment.id);
    fixture.storage.put(upload.key, PNG);
    let pending: Promise<Response> | undefined;
    await withStorageObject(key, async () => {
      pending = fixture.remove(attachment.id);
      await waitForLockWaiters(1);
      expect((await fixture.replace(attachment.id, upload.key)).status).toBe(
        200,
      );
    });
    expect((await pending!).status).toBe(409);
    expect((await assets())[0].objectKey).toBe(upload.key);
    expect(await comments()).toHaveLength(1);
  });
});

describe("attachment cleanup", () => {
  it("keeps the orphan lease on retry and moves its deadline on replacement", async () => {
    const fixture = await attachmentFixture();
    const { key, attachment } = await fixture.attach({
      placement: "description",
    });
    await orphan(fixture);
    const before = await lease(`storage-orphan:${key}`);
    expect(before).toBeDefined();
    expect(
      (await fixture.finalize(key, { placement: "description" })).status,
    ).toBe(200);
    expect(await lease(`storage-orphan:${key}`)).toEqual(before);

    const upload = await fixture.prepareReplacement(attachment.id);
    fixture.storage.put(upload.key, PNG);
    expect((await fixture.replace(attachment.id, upload.key)).status).toBe(200);
    expect(await lease(`storage-orphan:${key}`)).toBeUndefined();
    expect(await lease(`storage-orphan:${upload.key}`)).toMatchObject({
      owner: attachment.id,
      expiresAt: before!.expiresAt,
    });
    expect(await queued()).toEqual([key]);
  });

  /** An attachment whose orphan grace period has ended, not yet swept. */
  async function expiredOrphan() {
    const fixture = await attachmentFixture();
    const attached = await fixture.attach({ placement: "description" });
    await orphan(fixture);
    await expire("storage-orphan:");
    return { fixture, ...attached };
  }

  it("lets a replacement that is committing win over the sweeper", async () => {
    const { fixture, key, attachment } = await expiredOrphan();
    const upload = await fixture.prepareReplacement(attachment.id);
    fixture.storage.put(upload.key, PNG);
    const head = fixture.storage.holdHead();
    const reached = head.reached();
    const replaced = fixture.replace(attachment.id, upload.key);
    await reached;
    const pending: Promise<unknown>[] = [replaced];
    await db.transaction(async (tx) => {
      await tx
        .select()
        .from(schema.taskTable)
        .where(eq(schema.taskTable.id, fixture.task.id))
        .for("update");
      head.release();
      await waitForLockWaiters(1);
      pending.push(retryStorageCleanup());
      await waitForLockWaiters(2);
    });
    await Promise.all(pending);
    expect((await replaced).status).toBe(200);
    expect((await assets())[0].objectKey).toBe(upload.key);
    expect(fixture.storage.objects.has(key)).toBe(false);
    // The grace period carried over, so the next sweep takes the new file.
    await retryStorageCleanup();
    expect(await assets()).toEqual([]);
    expect(fixture.storage.objects.has(upload.key)).toBe(false);
  });

  it("lets a delete that is committing win over the sweeper", async () => {
    const { fixture, key, attachment } = await expiredOrphan();
    const pending: Promise<unknown>[] = [];
    let removed: Promise<Response> | undefined;
    await db.transaction(async (tx) => {
      // The delete stops at its own lease, holding the object and task locks.
      await tx
        .select()
        .from(schema.jobLeaseTable)
        .where(eq(schema.jobLeaseTable.name, `storage-orphan:${key}`))
        .for("update");
      removed = fixture.remove(attachment.id);
      pending.push(removed);
      await waitForLockWaiters(1);
      pending.push(retryStorageCleanup());
      await waitForLockWaiters(2);
    });
    await Promise.all(pending);
    expect((await removed!).status).toBe(200);
    await retryStorageCleanup();
    expect(await assets()).toEqual([]);
    expect(fixture.storage.objects.has(key)).toBe(false);
  });

  it.each(["replacement", "delete"])(
    "tells a %s queued behind the sweeper that the file is gone",
    async (operation) => {
      const { fixture, attachment } = await expiredOrphan();
      let run = () => fixture.remove(attachment.id);
      if (operation === "replacement") {
        const upload = await fixture.prepareReplacement(attachment.id);
        fixture.storage.put(upload.key, PNG);
        run = () => fixture.replace(attachment.id, upload.key);
      }
      const [, response] = await behindTaskLock(fixture.task.id, [
        retryStorageCleanup,
        run,
      ]);
      expect((response as Response).status).toBe(404);
      expect(await assets()).toEqual([]);
    },
  );

  it.each(["replacement", "explicit delete", "orphan removal"])(
    "never accepts the original upload again after %s",
    async (retirement) => {
      const fixture = await attachmentFixture();
      const { key, attachment } = await fixture.attach({
        placement: "description",
      });
      if (retirement === "replacement") {
        const upload = await fixture.prepareReplacement(attachment.id);
        fixture.storage.put(upload.key, PNG);
        await fixture.replace(attachment.id, upload.key);
      } else if (retirement === "explicit delete") {
        await fixture.remove(attachment.id);
      } else {
        await orphan(fixture);
        await expire("storage-orphan:");
      }
      // The sweep performs the orphan removal; the other two only queued it.
      if (retirement === "orphan removal") await retryStorageCleanup();

      const replay = async () => {
        fixture.storage.put(key, PNG);
        const results = [
          await fixture.finalize(key, { placement: "description" }),
          await fixture.request(
            "POST",
            `/task/image-upload/${fixture.task.id}/finalize`,
            { ...PNG, key, surface: "description" },
          ),
        ];
        return results.map((response) => response.status);
      };
      // The ordinary route refuses an embed key on its folder alone.
      expect(await replay()).toEqual([409, 400]);
      await retryStorageCleanup();
      expect(await queued()).not.toContain(key);
      expect(await replay()).toEqual([409, 400]);

      const marker = await lease(`storage-retired:${key}`);
      const week = 7 * 24 * 60 * 60 * 1000;
      expect(marker?.expiresAt.getTime()).toBeGreaterThan(
        Date.now() + week - 60_000,
      );
      // A late PUT through the old URL is removed once more when it expires.
      expect(fixture.storage.objects.has(key)).toBe(true);
      await expire("storage-retired:");
      await retryStorageCleanup();
      expect(fixture.storage.objects.has(key)).toBe(false);
      expect(await leases()).not.toContain(`storage-retired:${key}`);
      expect(await queued()).toEqual([]);
    },
  );

  it("never accepts a deleted ordinary upload again", async () => {
    const fixture = await attachmentFixture();
    const route = `/task/image-upload/${fixture.task.id}`;
    const body = { ...PNG, surface: "description" };
    const { key } = (await (
      await fixture.request("PUT", route, body)
    ).json()) as { key: string };
    const finalize = () =>
      fixture.request("POST", `${route}/finalize`, { ...body, key });
    fixture.storage.put(key, PNG);
    const { id } = (await (await finalize()).json()) as { id: string };
    expect((await fixture.remove(id)).status).toBe(200);
    await retryStorageCleanup();
    fixture.storage.put(key, PNG);
    expect((await finalize()).status).toBe(409);
  });

  it("keeps a failed final deletion queued and retired keys refused", async () => {
    const fixture = await attachmentFixture();
    const { key, attachment } = await fixture.attach();
    await fixture.remove(attachment.id);
    const send = vi.mocked(S3Client.prototype.send);
    const working = send.getMockImplementation()!;
    send.mockImplementation((async (command: unknown) => {
      if (command instanceof DeleteObjectCommand) throw new Error("offline");
      return (working as (input: unknown) => unknown)(command);
    }) as never);
    await expire("storage-retired:");
    expect((await retryStorageCleanup()).degraded).toBe(true);
    expect(await queued()).toEqual([key]);
    expect((await fixture.finalize(key)).status).toBe(409);
    send.mockImplementation(working);
    await retryStorageCleanup();
    expect(await queued()).toEqual([]);
    expect(await comments()).toEqual([]);
  });
});
