import { describe, expect, it, vi } from "vite-plus/test";
import { registerTools, type ToolRegistrar } from "./register.js";

const taskId = "task 1";
const attachmentId = "asset/1";
const file = { filename: "notes.txt", contentType: "text/plain", size: 12 };
const key = "task/comments/notes.txt";
const expiresAt = "2026-12-17T00:05:00.000Z";
const url = "https://storage.example/notes.txt?signature=temporary";
const headers = { "Content-Type": file.contentType };
const upload = { key, uploadUrl: url, headers, expiresAt };
const download = {
  method: "GET",
  url,
  expiresAt,
  filename: file.filename,
  mimeType: file.contentType,
  size: file.size,
};
const attachment = {
  id: attachmentId,
  taskId,
  filename: file.filename,
  mimeType: file.contentType,
  size: file.size,
  kind: "attachment",
  surface: "comment",
  createdBy: "user-1",
  createdAt: "2026-12-17T00:00:00.000Z",
  url: "https://kaneo.example/api/asset/asset%2F1",
};

function setup(response?: unknown) {
  const handlers = new Map<
    string,
    Parameters<ToolRegistrar["registerTool"]>[2]
  >();
  const json = vi.fn().mockResolvedValue(response);
  registerTools(
    { registerTool: (name, _config, callback) => handlers.set(name, callback) },
    { client: { json } },
  );
  return {
    json,
    call: async (name: string, args: unknown) => {
      const handler = handlers.get(name);
      expect(handler, name).toBeDefined();
      return handler?.(args);
    },
  };
}

describe("task attachment tools", () => {
  it.each([
    {
      tool: "list_task_attachments",
      args: { taskId },
      path: "/api/task-attachment/task%201",
      method: "GET",
      response: [attachment],
      result: [attachment],
    },
    {
      tool: "prepare_task_attachment_upload",
      args: { taskId, ...file },
      path: "/api/task/image-upload/task%201",
      method: "PUT",
      body: { ...file, surface: "comment" },
      response: upload,
      result: { key, method: "PUT", url, headers, expiresAt },
    },
    {
      tool: "prepare_task_attachment_upload",
      args: { taskId, attachmentId, ...file },
      path: "/api/task-attachment/task%201/asset%2F1/upload",
      method: "PUT",
      body: file,
      response: upload,
      result: { key, method: "PUT", url, headers, expiresAt },
    },
    {
      tool: "finalize_task_attachment_upload",
      args: { taskId, ...file, key, text: "See notes." },
      path: "/api/task-attachment/task%201",
      method: "POST",
      body: { ...file, key, placement: "comment", text: "See notes." },
      response: { attachment, commentId: "comment-1" },
      result: { attachment, commentId: "comment-1" },
    },
    {
      tool: "prepare_task_attachment_upload",
      args: { taskId, ...file, placement: "description" },
      path: "/api/task/image-upload/task%201",
      method: "PUT",
      body: { ...file, surface: "description" },
      response: upload,
      result: { key, method: "PUT", url, headers, expiresAt },
    },
    {
      tool: "finalize_task_attachment_upload",
      args: { taskId, ...file, key, placement: "description" },
      path: "/api/task-attachment/task%201",
      method: "POST",
      body: { ...file, key, placement: "description" },
      response: { attachment },
      result: { attachment },
    },
    {
      tool: "finalize_task_attachment_upload",
      args: { taskId, attachmentId, ...file, key },
      path: "/api/task-attachment/task%201/asset%2F1",
      method: "PUT",
      body: { ...file, key },
      response: attachment,
      result: attachment,
    },
    {
      tool: "get_task_attachment_download_url",
      args: { taskId, attachmentId },
      path: "/api/task-attachment/task%201/asset%2F1/download",
      method: "GET",
      response: download,
      result: download,
    },
    {
      tool: "delete_task_attachment",
      args: { taskId, attachmentId },
      path: "/api/task-attachment/task%201/asset%2F1",
      method: "DELETE",
      response: {
        attachment,
        descriptionChanged: false,
        updatedCommentIds: [],
        deletedCommentIds: ["comment-1"],
      },
      result: {
        attachment,
        descriptionChanged: false,
        updatedCommentIds: [],
        deletedCommentIds: ["comment-1"],
      },
    },
  ])(
    "calls $method $path from $tool",
    async ({ tool, args, path, method, body, response, result }) => {
      const { json, call } = setup(response);
      const outcome = await call(tool, args);
      expect(json).toHaveBeenCalledExactlyOnceWith(path, {
        method,
        ...(body && { body: JSON.stringify(body) }),
      });
      expect(outcome).toEqual({
        isError: false,
        content: [{ type: "text", text: JSON.stringify(result, null, 2) }],
      });
    },
  );

  it.each([
    ["prepare_task_attachment_upload", { attachmentId, placement: "comment" }],
    ["prepare_task_attachment_upload", { filename: "notes.txt\n" }],
    ["prepare_task_attachment_upload", { filename: " " }],
    ["prepare_task_attachment_upload", { contentType: "text/plain\t" }],
    ["prepare_task_attachment_upload", { contentType: "a".repeat(256) }],
    ["prepare_task_attachment_upload", { size: 0 }],
    ["prepare_task_attachment_upload", { size: 1.5 }],
    ["prepare_task_attachment_upload", { size: Number.MAX_SAFE_INTEGER + 1 }],
    ["finalize_task_attachment_upload", { attachmentId, placement: "comment" }],
    ["finalize_task_attachment_upload", { attachmentId, text: "" }],
    ["finalize_task_attachment_upload", { placement: "description", text: "" }],
    ["finalize_task_attachment_upload", { text: "a".repeat(10_001) }],
    ["finalize_task_attachment_upload", { key: "" }],
  ] as const)(
    "rejects invalid %s input %j before calling the API",
    async (tool, invalid) => {
      const { json, call } = setup();
      expect(
        (await call(tool, { taskId, ...file, key, ...invalid }))?.isError,
      ).toBe(true);
      expect(json).not.toHaveBeenCalled();
    },
  );
});
