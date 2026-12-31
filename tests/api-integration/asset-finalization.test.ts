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
  HeadObjectCommand,
  S3Client,
} from "../../apps/api/node_modules/@aws-sdk/client-s3";
import db, { schema } from "../../apps/api/src/database";
import { createApp } from "../../apps/api/src/index";
import { mockAuthenticatedSession } from "./helpers/auth";
import { resetTestDatabase } from "./helpers/database";
import {
  insertFixture,
  createProjectFixture,
  createWorkspaceMember,
} from "./helpers/fixtures";
import { readErrorBody } from "./helpers/error-body";

const oversized = { ContentLength: 65, ContentType: "image/png" };

async function fixture() {
  const member = await createWorkspaceMember();
  const { project } = await createProjectFixture({
    workspaceId: member.workspace.id,
  });
  const task = await insertFixture(schema.taskTable, {
    title: "Upload task",
    projectId: project.id,
  });
  mockAuthenticatedSession(member.user);
  const { app } = createApp();
  const body = {
    filename: "test.png",
    contentType: "image/png",
    size: 12,
    surface: "description",
  };
  const response = await app.request(`/api/task/image-upload/${task.id}`, {
    method: "PUT",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
  expect(response.status).toBe(200);
  const upload = (await response.json()) as { key: string; uploadUrl: string };
  const signedHeaders = new URL(upload.uploadUrl).searchParams
    .get("X-Amz-SignedHeaders")
    ?.split(";");
  expect(signedHeaders).toEqual(
    expect.arrayContaining(["content-length", "content-type"]),
  );
  return {
    key: upload.key,
    finalize(overrides: Record<string, unknown> = {}) {
      return app.request(`/api/task/image-upload/${task.id}/finalize`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ ...body, key: upload.key, ...overrides }),
      });
    },
  };
}

describe("asset finalization proof", () => {
  beforeEach(async () => {
    await resetTestDatabase();
    vi.stubEnv("S3_ENDPOINT", "https://storage.example.test");
    vi.stubEnv("S3_BUCKET", "local-test-bucket");
    vi.stubEnv("S3_ACCESS_KEY_ID", "local-test-key");
    vi.stubEnv("S3_SECRET_ACCESS_KEY", "local-test-secret");
    vi.stubEnv("S3_KEY_PREFIX", "");
    vi.stubEnv("S3_MAX_IMAGE_UPLOAD_BYTES", "64");
  });
  afterEach(() => vi.unstubAllEnvs());

  it("does not create records for nonexistent objects", async () => {
    const send = vi.spyOn(S3Client.prototype, "send").mockRejectedValue(
      Object.assign(new Error("provider-private-detail"), {
        name: "NotFound",
      }),
    );
    const { finalize } = await fixture();
    const response = await finalize();
    expect(response.status).toBe(400);
    expect(await readErrorBody(response)).toMatchObject({
      message: "Uploaded object was not found.",
      code: "BAD_REQUEST",
    });
    expect(await db.select().from(schema.assetTable)).toHaveLength(0);
    expect(send).toHaveBeenCalledExactlyOnceWith(
      expect.any(HeadObjectCommand),
      expect.objectContaining({ abortSignal: expect.any(AbortSignal) }),
    );
  });

  it.each([
    { ContentLength: 13, ContentType: "image/png" },
    { ContentLength: 12, ContentType: "text/html" },
    { ContentLength: 0, ContentType: "image/png" },
    { ContentType: "image/png" },
  ])(
    "rejects inconsistent metadata %j without deleting in-limit objects",
    async (metadata) => {
      const send = vi
        .spyOn(S3Client.prototype, "send")
        .mockImplementation(async () => metadata);
      const { finalize } = await fixture();
      const response = await finalize();
      expect(response.status).toBe(400);
      expect(await db.select().from(schema.assetTable)).toHaveLength(0);
      expect(send).toHaveBeenCalledOnce();
    },
  );

  it("removes an oversized object left by an old upload URL without creating an asset", async () => {
    const send = vi
      .spyOn(S3Client.prototype, "send")
      .mockImplementationOnce(async () => oversized)
      .mockImplementationOnce(async () => ({}));
    const { key, finalize } = await fixture();
    const response = await finalize();
    expect(response.status).toBe(400);
    expect(send).toHaveBeenCalledTimes(2);
    const deleted = send.mock.lastCall?.[0];
    expect(deleted).toBeInstanceOf(DeleteObjectCommand);
    expect(deleted).toMatchObject({
      input: { Key: key, Bucket: "local-test-bucket" },
    });
    expect(await db.select().from(schema.assetTable)).toHaveLength(0);
  });

  it.each(["head", "delete"])(
    "fails closed without provider details when %s fails",
    async (stage) => {
      const send = vi.spyOn(S3Client.prototype, "send");
      if (stage === "delete")
        send.mockImplementationOnce(async () => oversized);
      send.mockRejectedValueOnce(
        new Error("https://storage.example.test/?credential=secret"),
      );
      const { finalize } = await fixture();
      const response = await finalize();
      expect(response.status).toBe(503);
      expect(await readErrorBody(response)).toMatchObject({
        message: "Unable to verify uploaded object.",
        code: "SERVICE_UNAVAILABLE",
      });
      expect(await db.select().from(schema.assetTable)).toHaveLength(0);
    },
  );

  it("checks key ownership before contacting storage", async () => {
    const send = vi
      .spyOn(S3Client.prototype, "send")
      .mockRejectedValue(new Error("must not run"));
    const { finalize } = await fixture();
    const response = await finalize({
      key: "workspace/foreign/project/foreign/task/foreign/descriptions/x.png",
    });
    expect(response.status).toBe(400);
    expect(await readErrorBody(response)).toMatchObject({
      message: "Image upload key does not match the task context.",
      code: "BAD_REQUEST",
    });
    expect(send).not.toHaveBeenCalled();
    expect(await db.select().from(schema.assetTable)).toHaveLength(0);
  });

  it("persists verified metadata and preserves an existing record on failed refinalization", async () => {
    const send = vi
      .spyOn(S3Client.prototype, "send")
      .mockImplementation(async () => ({
        ContentLength: 12,
        ContentType: "image/png",
      }));
    vi.stubEnv("KANEO_API_URL", "https://proxy.kaneo.internal");
    const { key, finalize } = await fixture();
    const first = await finalize();
    expect(first.status).toBe(200);
    const second = await finalize();
    expect(second.status).toBe(200);
    const payload = await first.json();
    expect(await second.json()).toEqual(payload);
    const [asset] = await db.select().from(schema.assetTable);
    expect(payload.url).toBe(
      `https://proxy.kaneo.internal/api/asset/${asset?.id}`,
    );
    expect(asset).toMatchObject({
      objectKey: key,
      size: 12,
      mimeType: "image/png",
      kind: "image",
    });
    send.mockRejectedValueOnce(
      Object.assign(new Error("not found"), { name: "NotFound" }),
    );
    expect((await finalize({ filename: "changed.png" })).status).toBe(400);
    expect(await db.select().from(schema.assetTable)).toEqual([asset]);
  });
});
