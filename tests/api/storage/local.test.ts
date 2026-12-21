import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vite-plus/test";
import {
  resolveLocalObjectPath,
  verifyLocalUploadClaim,
  writeLocalObject,
} from "../../../apps/api/src/storage/local";
import {
  assertTaskImageKeyMatchesContext,
  copyTaskAssetObject,
  createProjectBackgroundUploadUrl,
  createTaskImageUploadUrl,
  deleteS3Object,
  getPrivateObject,
  isStorageConfigured,
  resolveLocalStorageConfig,
  verifyTaskAssetUpload,
} from "../../../apps/api/src/storage/s3";

const trackedKeys = [
  "AUTH_SECRET",
  "KANEO_API_URL",
  "LOCAL_STORAGE_PATH",
  "S3_BUCKET",
  "S3_ENDPOINT",
  "S3_KEY_PREFIX",
  "STORAGE_BACKEND",
] as const;

describe("local storage", () => {
  const original = new Map<string, string | undefined>();
  let rootPath = "";

  beforeEach(async () => {
    for (const key of trackedKeys) {
      original.set(key, process.env[key]);
      delete process.env[key];
    }
    rootPath = await mkdtemp(path.join(tmpdir(), "kaneo-local-storage-"));
    process.env.STORAGE_BACKEND = "local";
    process.env.LOCAL_STORAGE_PATH = rootPath;
    process.env.AUTH_SECRET = "test-auth-secret-with-at-least-32-characters";
  });

  afterEach(async () => {
    for (const key of trackedKeys) {
      const value = original.get(key);
      if (value === undefined) {
        delete process.env[key];
      } else {
        process.env[key] = value;
      }
    }
    await rm(rootPath, { recursive: true, force: true });
  });

  it("rejects object keys that escape the storage root", () => {
    for (const key of [
      "../secret.txt",
      "workspace/../../secret.txt",
      "/etc/passwd",
      "workspace//file.txt",
      "workspace/.hidden",
      "workspace\\file.txt",
    ]) {
      expect(() => resolveLocalObjectPath(rootPath, key)).toThrow(
        "Invalid storage object key.",
      );
    }
    expect(resolveLocalObjectPath(rootPath, "workspace/w1/file.txt")).toBe(
      path.join(rootPath, "workspace", "w1", "file.txt"),
    );
  });

  it("creates signed local upload URLs without S3 configuration", async () => {
    expect(isStorageConfigured()).toBe(true);

    const upload = await createTaskImageUploadUrl({
      workspaceId: "workspace-1",
      projectId: "project-1",
      taskId: "task-1",
      surface: "description",
      filename: "report.pdf",
      contentType: "application/pdf",
      size: 5,
    });

    const url = new URL(upload.uploadUrl, "https://kaneo.example.test");
    expect(url.pathname).toBe("/api/storage/local-upload");
    expect(url.searchParams.get("key")).toBe(upload.key);
    expect(
      assertTaskImageKeyMatchesContext(upload.key, {
        workspaceId: "workspace-1",
        projectId: "project-1",
        taskId: "task-1",
        surface: "description",
      }),
    ).toBe(true);

    const claim = {
      key: upload.key,
      contentType: "application/pdf",
      size: 5,
      expiresAt: Number(url.searchParams.get("expires")),
    };
    const signature = url.searchParams.get("signature") || "";
    expect(verifyLocalUploadClaim(claim, signature)).toBe(true);
    expect(verifyLocalUploadClaim({ ...claim, size: 6 }, signature)).toBe(
      false,
    );
    expect(verifyLocalUploadClaim(claim, signature, claim.expiresAt + 1)).toBe(
      false,
    );
  });

  it("writes, verifies, reads, copies, and deletes local objects", async () => {
    const upload = await createTaskImageUploadUrl({
      workspaceId: "workspace-1",
      projectId: "project-1",
      taskId: "task-1",
      surface: "comment",
      filename: "notes.txt",
      contentType: "text/plain",
      size: 5,
    });
    const config = resolveLocalStorageConfig();
    await writeLocalObject(
      config,
      {
        key: upload.key,
        contentType: "text/plain",
        size: 5,
        expiresAt: Math.floor(Date.now() / 1000) + 60,
      },
      new Response("hello").body,
    );

    await expect(
      verifyTaskAssetUpload(upload.key, {
        size: 5,
        contentType: "text/plain",
      }),
    ).resolves.toEqual({ size: 5, contentType: "text/plain" });
    await expect(
      verifyTaskAssetUpload(upload.key, {
        size: 4,
        contentType: "text/plain",
      }),
    ).rejects.toThrow("does not match");

    const object = await getPrivateObject(upload.key);
    expect(object.contentType).toBe("text/plain");
    expect(object.contentLength).toBe(5);
    expect(await new Response(object.body as BodyInit).text()).toBe("hello");

    const copiedKey = await copyTaskAssetObject({
      sourceKey: upload.key,
      destination: {
        workspaceId: "workspace-1",
        projectId: "project-1",
        taskId: "task-2",
        surface: "comment",
        filename: "notes.txt",
        contentType: "text/plain",
      },
    });
    expect(
      await readFile(resolveLocalObjectPath(rootPath, copiedKey), "utf8"),
    ).toBe("hello");

    await deleteS3Object(upload.key);
    await deleteS3Object(copiedKey);
    await expect(getPrivateObject(upload.key)).rejects.toThrow();
    await expect(getPrivateObject(copiedKey)).rejects.toThrow();
  });

  it("rejects local writes that do not match the signed size", async () => {
    const config = resolveLocalStorageConfig();
    await expect(
      writeLocalObject(
        config,
        {
          key: "workspace/w1/project/p1/task/t1/descriptions/file.txt",
          contentType: "text/plain",
          size: 3,
          expiresAt: Math.floor(Date.now() / 1000) + 60,
        },
        new Response("hello").body,
      ),
    ).rejects.toThrow("larger than the declared size");
  });

  it("creates local project background upload URLs", async () => {
    const upload = await createProjectBackgroundUploadUrl({
      workspaceId: "workspace-1",
      projectId: "project-1",
      contentType: "image/png",
      size: 10,
    });
    expect(upload.key).toContain("/backgrounds/background-");
    expect(upload.uploadUrl).toContain("/api/storage/local-upload?");
  });

  it("is not configured without a local storage path", () => {
    delete process.env.LOCAL_STORAGE_PATH;
    expect(isStorageConfigured()).toBe(false);
  });
});
