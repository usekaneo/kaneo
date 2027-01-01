import { eq, sql } from "drizzle-orm";
import { expect, vi } from "vite-plus/test";
import {
  DeleteObjectCommand,
  HeadObjectCommand,
  S3Client,
} from "../../../apps/api/node_modules/@aws-sdk/client-s3";
import db, { schema } from "../../../apps/api/src/database";
import { createApp } from "../../../apps/api/src/index";
import { mockAuthenticatedSession } from "./auth";
import { createProjectFixture, createWorkspaceMember } from "./fixtures";

export const PNG = {
  filename: "shot.png",
  contentType: "image/png",
  size: 12,
};
export const PDF = {
  filename: "report.pdf",
  contentType: "application/pdf",
  size: 20,
};

export function stubStorageEnv() {
  vi.stubEnv("S3_ENDPOINT", "https://storage.example.test");
  vi.stubEnv("S3_BUCKET", "local-test-bucket");
  vi.stubEnv("S3_ACCESS_KEY_ID", "local-test-key");
  vi.stubEnv("S3_SECRET_ACCESS_KEY", "local-test-secret");
  vi.stubEnv("S3_KEY_PREFIX", "");
  vi.stubEnv("S3_MAX_IMAGE_UPLOAD_BYTES", "1024");
}

/** An in-memory bucket behind the S3 client. `put` stands in for the signed PUT. */
export function fakeStorage() {
  const objects = new Map<string, { size: number; type: string }>();
  let gate: Promise<void> | undefined;
  const waiting: (() => void)[] = [];
  const send = vi.spyOn(S3Client.prototype, "send").mockImplementation((async (
    command: unknown,
  ) => {
    if (command instanceof HeadObjectCommand) {
      waiting.shift()?.();
      if (gate) await gate;
      const object = objects.get(command.input.Key ?? "");
      if (!object)
        throw Object.assign(new Error("missing"), { name: "NotFound" });
      return { ContentLength: object.size, ContentType: object.type };
    }
    if (command instanceof DeleteObjectCommand)
      objects.delete(command.input.Key ?? "");
    return {};
  }) as never);
  return {
    objects,
    send,
    put(key: string, file: { size: number; contentType: string }) {
      objects.set(key, { size: file.size, type: file.contentType });
    },
    heads: () =>
      send.mock.calls.filter(
        ([command]) => command instanceof HeadObjectCommand,
      ).length,
    /** Holds every HEAD until released; `reached(n)` resolves once n arrive. */
    holdHead() {
      let release!: () => void;
      gate = new Promise<void>((resolve) => {
        release = () => {
          gate = undefined;
          resolve();
        };
      });
      return {
        release,
        reached: (count = 1) =>
          Promise.all(
            Array.from(
              { length: count },
              () => new Promise<void>((resolve) => waiting.push(resolve)),
            ),
          ),
      };
    },
  };
}

export type Attachment = {
  id: string;
  taskId: string;
  filename: string;
  mimeType: string;
  size: number;
  kind: string;
  surface: string;
  createdBy: string | null;
  createdAt: string;
  url: string;
};
export type Upload = {
  key: string;
  uploadUrl: string;
  headers: Record<string, string>;
  expiresAt: string;
};

export async function attachmentFixture() {
  const member = await createWorkspaceMember();
  const { project } = await createProjectFixture({
    workspaceId: member.workspace.id,
  });
  const [task] = await db
    .insert(schema.taskTable)
    .values({
      title: "Attachment task",
      description: "Start",
      projectId: project.id,
      status: "to-do",
      position: 0,
    })
    .returning();
  const storage = fakeStorage();
  mockAuthenticatedSession(member.user);
  const { app } = createApp();

  const request = async (
    method: string,
    path: string,
    body?: unknown,
    headers: Record<string, string> = {},
  ) =>
    app.request(`/api${path}`, {
      method,
      headers: { "content-type": "application/json", ...headers },
      body: body === undefined ? undefined : JSON.stringify(body),
    });

  const base = `/task-attachment/${task.id}`;

  async function prepare(
    file: typeof PNG = PNG,
    placement: "comment" | "description" = "comment",
  ) {
    const response = await request("PUT", `/task/image-upload/${task.id}`, {
      ...file,
      surface: placement,
      embed: true,
    });
    expect(response.status, await response.clone().text()).toBe(200);
    return (await response.json()) as Upload;
  }

  async function prepareReplacement(attachmentId: string, file = PNG) {
    const response = await request(
      "PUT",
      `${base}/${attachmentId}/upload`,
      file,
    );
    expect(response.status, await response.clone().text()).toBe(200);
    return (await response.json()) as Upload;
  }

  const finalize = (key: string, body: Record<string, unknown> = {}) =>
    request("POST", base, { ...PNG, key, ...body });
  const replace = (
    attachmentId: string,
    key: string,
    body: Record<string, unknown> = {},
  ) => request("PUT", `${base}/${attachmentId}`, { ...PNG, key, ...body });
  const remove = (attachmentId: string) =>
    request("DELETE", `${base}/${attachmentId}`);

  async function attach(
    options: {
      file?: typeof PNG;
      placement?: "comment" | "description";
      text?: string;
    } = {},
  ) {
    const { file = PNG, placement = "comment", text } = options;
    const upload = await prepare(file, placement);
    storage.put(upload.key, file);
    const response = await finalize(upload.key, { ...file, placement, text });
    expect(response.status, await response.clone().text()).toBe(200);
    const result = (await response.json()) as {
      attachment: Attachment;
      commentId?: string;
    };
    return { ...result, key: upload.key };
  }

  return {
    ...member,
    project,
    task,
    app,
    storage,
    base,
    request,
    prepare,
    prepareReplacement,
    finalize,
    replace,
    remove,
    attach,
  };
}

export type AttachmentFixture = Awaited<ReturnType<typeof attachmentFixture>>;

export const taskDescription = async (taskId: string) =>
  (
    await db.query.taskTable.findFirst({
      where: eq(schema.taskTable.id, taskId),
    })
  )?.description;

export const comments = () =>
  db.query.activityTable.findMany({
    where: eq(schema.activityTable.type, "comment"),
  });

export const assets = () => db.query.assetTable.findMany();

export const leases = async () =>
  (await db.query.jobLeaseTable.findMany()).map((lease) => lease.name);

export const queued = async () =>
  (await db.query.storageCleanupTable.findMany()).map((row) => row.objectKey);

export async function lockWaiters() {
  const result = await db.execute(sql`
    SELECT count(*)::int AS waiting FROM pg_stat_activity
    WHERE datname = current_database() AND wait_event_type = 'Lock'
  `);
  return result.rows[0].waiting as number;
}

export async function waitForLockWaiters(count: number) {
  await vi.waitFor(async () => expect(await lockWaiters()).toBe(count), {
    timeout: 5000,
    interval: 20,
  });
}
