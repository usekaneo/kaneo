import { mkdtemp, readdir, rm } from "node:fs/promises";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { eq } from "drizzle-orm";
import { afterEach, beforeEach, expect, it, vi } from "vite-plus/test";
import { serve } from "../../apps/api/node_modules/@hono/node-server";
import db, { schema } from "../../apps/api/src/database";
import { retryStorageCleanup } from "../../apps/api/src/storage/cleanup-queue";
import updateTaskAssignee from "../../apps/api/src/task/controllers/update-task-assignee";
import {
  registerTools,
  type ToolRegistrar,
} from "../../packages/mcp/src/tools/register";
import { resetTestDatabase } from "./helpers/database";
import { addWorkspaceMember } from "./helpers/project-access/add-workspace-member";
import {
  attachmentFixture,
  type Attachment,
  PDF,
  queued,
  stubStorageEnv,
} from "./helpers/task-attachment";

let directory: string;
let server: ReturnType<typeof serve> | undefined;

beforeEach(async () => {
  await resetTestDatabase();
  stubStorageEnv();
  directory = await mkdtemp(join(tmpdir(), "kaneo-mcp-storage-"));
  vi.stubEnv("LOCAL_STORAGE_PATH", directory);
});
afterEach(async () => {
  server?.close();
  server = undefined;
  vi.unstubAllEnvs();
  await rm(directory, { recursive: true, force: true });
});

/** The MCP tools against a listening API, as an agent would use them. */
async function agentFixture() {
  const fixture = await attachmentFixture();
  const listening = await new Promise<AddressInfo>((resolve) => {
    server = serve(
      { fetch: fixture.app.fetch, port: 0, hostname: "127.0.0.1" },
      resolve,
    );
  });
  const origin = `http://127.0.0.1:${listening.port}`;
  vi.stubEnv("KANEO_API_URL", origin);

  const handlers = new Map<
    string,
    Parameters<ToolRegistrar["registerTool"]>[2]
  >();
  registerTools(
    { registerTool: (name, _config, handler) => handlers.set(name, handler) },
    {
      client: {
        async json<T>(path: string, init?: RequestInit) {
          const response = await fetch(`${origin}${path}`, {
            ...init,
            headers: { "content-type": "application/json" },
          });
          if (!response.ok) throw new Error(await response.text());
          return (await response.json()) as T;
        },
      },
    },
  );
  async function call<T>(name: string, args: Record<string, unknown>) {
    const result = await handlers.get(name)?.({
      taskId: fixture.task.id,
      ...args,
    });
    const content = result?.content[0];
    if (content?.type !== "text") throw new Error(`No result from ${name}`);
    expect(result?.isError, content.text).toBeFalsy();
    return JSON.parse(content.text) as T;
  }
  return { ...fixture, call };
}

type Signed = {
  key: string;
  method: string;
  url: string;
  headers: Record<string, string>;
  expiresAt: string;
};
const send = ({ url, method, headers }: Signed, body?: Uint8Array) =>
  fetch(url, { method, headers, body: body as BodyInit | undefined });
const bytesOf = (size: number, seed: number) =>
  Uint8Array.from({ length: size }, (_, index) => (index * seed) % 256);

it("uploads, downloads, replaces and deletes a file through MCP", async () => {
  const { call, task, user, workspace } = await agentFixture();
  const assignees = [
    await addWorkspaceMember(workspace.id),
    await addWorkspaceMember(workspace.id),
  ];
  for (const { id } of assignees)
    await updateTaskAssignee({
      id: task.id,
      change: { add: id },
      currentUserId: user.id,
    });

  const first = bytesOf(PDF.size, 7);
  const upload = await call<Signed>("prepare_task_attachment_upload", PDF);
  expect(Date.parse(upload.expiresAt)).toBeGreaterThan(Date.now());
  expect((await send(upload, first)).status).toBe(204);
  const { attachment } = await call<{ attachment: Attachment }>(
    "finalize_task_attachment_upload",
    { ...PDF, key: upload.key },
  );
  expect(attachment).toMatchObject({
    taskId: task.id,
    createdBy: user.id,
    mimeType: PDF.contentType,
    size: PDF.size,
  });

  const notified = await db.query.notificationTable.findMany({
    where: eq(schema.notificationTable.type, "task_comment"),
  });
  expect(notified.map(({ userId }) => userId).sort()).toEqual(
    assignees.map(({ id }) => id).sort(),
  );

  const attachmentId = attachment.id;
  const download = await call<Signed>("get_task_attachment_download_url", {
    attachmentId,
  });
  expect(download.url).not.toContain(Object.values(download.headers)[0]);
  const response = await send(download);
  expect(response.status).toBe(200);
  expect(new Uint8Array(await response.arrayBuffer())).toEqual(first);
  expect(response.headers.get("content-disposition")).toContain(
    'attachment; filename="report.pdf"',
  );
  expect((await send({ ...download, headers: {} })).status).toBe(403);

  const second = bytesOf(PDF.size, 11);
  const replacement = await call<Signed>("prepare_task_attachment_upload", {
    ...PDF,
    attachmentId,
  });
  expect((await send(replacement, second)).status).toBe(204);
  await call("finalize_task_attachment_upload", {
    ...PDF,
    attachmentId,
    key: replacement.key,
  });
  const latest = await call<Signed>("get_task_attachment_download_url", {
    attachmentId,
  });
  expect(new Uint8Array(await (await send(latest)).arrayBuffer())).toEqual(
    second,
  );

  await call("delete_task_attachment", { attachmentId });
  expect(await retryStorageCleanup()).toEqual({ degraded: false });
  expect(await queued()).toEqual([]);
  const left = await readdir(directory, {
    recursive: true,
    withFileTypes: true,
  });
  expect(left.filter((entry) => entry.isFile())).toEqual([]);
  expect((await send(latest)).status).toBe(404);
});
