import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Readable } from "node:stream";
import { OpenAPIHono } from "@hono/zod-openapi";
import { afterEach, beforeEach, expect, it, vi } from "vite-plus/test";
import type { ApiEnvironment } from "../../../apps/api/src/api-environment";
import { localStore } from "../../../apps/api/src/storage/local-store";
import { writeObject } from "../../../apps/api/src/storage/proxied-backend";
import {
  assertTaskImageKeyMatchesContext,
  copyTaskAssetObject,
  createPrivateObjectDownloadUrl,
  createTaskImageUploadUrl,
  deleteS3Object,
  getPrivateObject,
  headStorageBucket,
  isStorageConfigured,
  verifyTaskAssetUpload,
} from "../../../apps/api/src/storage/s3";
import { registerStorageDownloadRoute } from "../../../apps/api/src/storage/download-route";
import { registerStorageUploadRoute } from "../../../apps/api/src/storage/upload-route";

const file = {
  workspaceId: "w1",
  projectId: "p1",
  taskId: "t1",
  surface: "comment" as const,
  filename: "clip.mp4",
  contentType: "video/mp4",
  size: 10,
};
const api = new OpenAPIHono<ApiEnvironment>();
registerStorageUploadRoute(api);
registerStorageDownloadRoute(api);
let directory: string;

beforeEach(async () => {
  directory = await mkdtemp(join(tmpdir(), "kaneo-storage-"));
  vi.stubEnv("LOCAL_STORAGE_PATH", directory);
  vi.stubEnv("AZURE_STORAGE_CONTAINER_URL", undefined);
  vi.stubEnv("AUTH_SECRET", "test-secret-with-at-least-32-chars");
  vi.stubEnv("KANEO_API_URL", "https://kaneo.example.com/api");
  vi.stubEnv("S3_ENDPOINT", undefined);
  vi.stubEnv("S3_KEY_PREFIX", "stage");
  vi.spyOn(console, "error").mockImplementation(() => {});
});

afterEach(async () => {
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
  await rm(directory, { recursive: true, force: true });
});

function put(headers: Record<string, string>, body = "0123456789") {
  return api.request("/storage/upload", {
    method: "PUT",
    headers: { ...headers, "Content-Length": String(body.length) },
    body,
  });
}

async function read(key: string, range?: string) {
  const object = await getPrivateObject(key, range);
  return {
    text: await new Response(object.body as ReadableStream).text(),
    contentRange: object.contentRange,
  };
}

it("stores, copies, deletes and serves files and byte ranges without S3", async () => {
  const { key, uploadUrl, headers } = await createTaskImageUploadUrl(file);
  expect(uploadUrl).toBe("https://kaneo.example.com/api/storage/upload");
  expect((await put(headers)).status).toBe(204);
  await expect(verifyTaskAssetUpload(key, file)).resolves.toEqual({
    size: 10,
    contentType: "video/mp4",
  });

  const copy = await copyTaskAssetObject({
    sourceKey: key,
    destination: { ...file, taskId: "t2" },
  });
  await deleteS3Object(key);
  await deleteS3Object(key);
  await expect(verifyTaskAssetUpload(key, file)).rejects.toThrow(
    "Uploaded object was not found.",
  );
  expect((await read(copy)).text).toBe("0123456789");
  await headStorageBucket(AbortSignal.timeout(1000));

  expect(await read(copy, "bytes=2-4")).toEqual({
    text: "234",
    contentRange: "bytes 2-4/10",
  });
  expect((await read(copy, "bytes=7-99")).contentRange).toBe("bytes 7-9/10");
  expect((await read(copy, "bytes=-3")).text).toBe("789");
  for (const range of ["bytes=10-", "bytes=-0", "bytes=4-2"]) {
    await expect(read(copy, range)).rejects.toMatchObject({
      name: "InvalidRange",
    });
  }
});

it("rejects other sizes, changed or expired tokens and overwrites", async () => {
  const { key, headers } = await createTaskImageUploadUrl(file);

  expect((await put(headers, "too long for this")).status).toBe(400);
  expect((await put({})).status).toBe(403);
  vi.useFakeTimers({ now: Date.now() + 301_000, toFake: ["Date"] });
  expect((await put(headers)).status).toBe(403);
  vi.useRealTimers();

  expect((await put(headers)).status).toBe(204);
  expect((await put(headers, "9876543210")).status).toBe(503);
  // The name of an unfinished upload is not a valid key.
  expect(assertTaskImageKeyMatchesContext(key, file)).toBe(true);
  expect(assertTaskImageKeyMatchesContext(`${key}~`, file)).toBe(false);
  expect((await read(key)).text).toBe("0123456789");
});

it("serves signed downloads as attachments until the token expires", async () => {
  const { key, headers } = await createTaskImageUploadUrl(file);
  const get = (headers: Record<string, string>) =>
    api.request("/storage/download", { headers });
  const download = await createPrivateObjectDownloadUrl(key, "page.html");
  expect(download.url).toBe("https://kaneo.example.com/api/storage/download");
  expect((await get(download.headers)).status).toBe(404);
  expect((await put(headers)).status).toBe(204);

  const response = await get(download.headers);
  expect(response.status).toBe(200);
  expect(await response.text()).toBe("0123456789");
  expect(Object.fromEntries(response.headers)).toMatchObject({
    "cache-control": "private, no-store",
    "content-disposition": expect.stringMatching(/^attachment;/),
    "content-length": "10",
    "content-type": "application/octet-stream",
    "x-content-type-options": "nosniff",
  });

  // An upload token names the same key, but must not read it, or vice versa.
  const [uploadToken] = Object.values(headers).slice(-1);
  const [downloadToken] = Object.values(download.headers);
  expect((await get({ "X-Kaneo-Download-Token": uploadToken })).status).toBe(
    403,
  );
  expect((await put({ "X-Kaneo-Upload-Token": downloadToken })).status).toBe(
    403,
  );

  vi.useFakeTimers({
    now: Date.parse(download.expiresAt),
    toFake: ["Date"],
  });
  expect((await get(download.headers)).status).toBe(403);
  vi.useRealTimers();
});

it("survives a source that fails before the store reads it", async () => {
  const body = new Readable({ read() {} });
  const write = writeObject(
    localStore(directory),
    { ...file, key: "broken" },
    body,
  );
  body.destroy(new Error("connection lost"));

  await expect(write).rejects.toThrow();
  await expect(getPrivateObject("broken")).rejects.toMatchObject({
    code: "ENOENT",
  });
});

it("never leaves the storage directory", async () => {
  await expect(deleteS3Object("../outside")).rejects.toThrow(
    "Invalid storage key.",
  );
  await expect(getPrivateObject("../outside")).rejects.toThrow(
    "Invalid storage key.",
  );
});

it("refuses two stores at once", () => {
  expect(isStorageConfigured()).toBe(true);
  vi.stubEnv("AZURE_STORAGE_CONTAINER_URL", "https://a.blob.example.test/b");
  expect(isStorageConfigured()).toBe(false);
});
