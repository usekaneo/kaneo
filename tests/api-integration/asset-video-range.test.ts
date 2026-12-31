import { randomUUID } from "node:crypto";
import { beforeEach, expect, it, vi } from "vite-plus/test";
import { schema } from "../../apps/api/src/database";
import { createApp } from "../../apps/api/src/index";
import { mockAuthenticatedSession } from "./helpers/auth";
import { resetTestDatabase } from "./helpers/database";
import {
  createProjectFixture,
  createWorkspaceMember,
  insertFixture,
} from "./helpers/fixtures";

const { readObject } = vi.hoisted(() => ({ readObject: vi.fn() }));
vi.mock("../../apps/api/src/storage/s3", async (original) => ({
  ...(await original<object>()),
  getPrivateObject: readObject,
}));

beforeEach(async () => {
  await resetTestDatabase();
  readObject.mockReset();
});

async function requestAsset(mimeType: string, range?: string) {
  const { user, workspace } = await createWorkspaceMember();
  const { project } = await createProjectFixture({ workspaceId: workspace.id });
  const asset = await insertFixture(schema.assetTable, {
    workspaceId: workspace.id,
    projectId: project.id,
    objectKey: randomUUID(),
    filename: "demo",
    mimeType,
    size: 10,
    surface: "description",
    createdBy: user.id,
  });
  mockAuthenticatedSession(user);
  return createApp().app.request(`/api/asset/${asset.id}`, {
    headers: range ? { Range: range } : {},
  });
}

function storedObject(contentType: string, contentRange?: string) {
  return {
    body: new Uint8Array([1, 2, 3]),
    contentType,
    contentLength: 3,
    contentRange,
  };
}

it("returns the requested part of a video and still offers it as a download", async () => {
  readObject.mockResolvedValue(storedObject("video/mp4", "bytes 2-4/10"));

  const response = await requestAsset("video/mp4", "bytes=2-4");

  expect(readObject).toHaveBeenCalledWith(expect.any(String), "bytes=2-4");
  expect(response.status).toBe(206);
  expect(response.headers.get("content-range")).toBe("bytes 2-4/10");
  expect(response.headers.get("accept-ranges")).toBe("bytes");
  expect(response.headers.get("content-type")).toBe("video/mp4");
  expect(response.headers.get("content-disposition")).toMatch(/^attachment;/);
});

it.each([
  ["video/webm", undefined, "video/webm"],
  ["video/webm", "bytes=0-1,4-5", "video/webm"],
  ["video/x-msvideo", "bytes=0-1", "application/octet-stream"],
  ["text/html", "bytes=0-1", "application/octet-stream"],
])("sends %s in full for the range %s", async (mimeType, range, sentType) => {
  readObject.mockResolvedValue(storedObject(mimeType));

  const response = await requestAsset(mimeType, range);

  expect(readObject).toHaveBeenCalledWith(expect.any(String), undefined);
  expect(response.status).toBe(200);
  expect(response.headers.get("content-type")).toBe(sentType);
});

it("rejects a range outside the video", async () => {
  readObject.mockRejectedValue(
    Object.assign(new Error("out of range"), { name: "InvalidRange" }),
  );

  const response = await requestAsset("video/mp4", "bytes=99-");

  expect(response.status).toBe(416);
  expect(response.headers.get("content-range")).toBe("bytes */10");
});
