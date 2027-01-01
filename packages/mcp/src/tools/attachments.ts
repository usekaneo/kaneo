import { z } from "zod";
import { readOnly, run } from "../utils/mcp-result.js";
import type { RegisterTool, ToolClient } from "./register.js";

const taskIdSchema = z.string().trim().min(1);
const attachmentIdSchema = z.string().trim().min(1);
const taskInput = z.object({ taskId: taskIdSchema });
const attachmentInput = taskInput.extend({ attachmentId: attachmentIdSchema });

const fileString = z
  .string()
  .max(255)
  .refine((value) => value.trim().length > 0, "Must not be blank")
  .refine(
    (value) => !/[\p{Cc}\p{Zl}\p{Zp}]/u.test(value),
    "Must not contain control characters or line breaks",
  );

const uploadInput = taskInput.extend({
  attachmentId: attachmentIdSchema
    .optional()
    .describe("Supply to replace an existing attachment."),
  filename: fileString,
  contentType: fileString,
  size: z.number().int().positive().describe("Exact file size in bytes."),
  placement: z
    .enum(["comment", "description"])
    .optional()
    .describe("New uploads only. Defaults to comment."),
});

const omitsPlacementOnReplace = (input: {
  attachmentId?: string;
  placement?: string;
}) => input.attachmentId === undefined || input.placement === undefined;

const placementError = {
  path: ["placement"],
  message: "Omit placement when replacing an attachment",
};

const prepareInput = uploadInput.refine(
  omitsPlacementOnReplace,
  placementError,
);

const finalizeInput = uploadInput
  .extend({
    key: z.string().min(1).describe("Upload key returned by preparation."),
    text: z
      .string()
      .max(10_000)
      .optional()
      .describe("Optional text for a new comment."),
  })
  .refine(omitsPlacementOnReplace, placementError)
  .refine(
    ({ attachmentId, placement, text }) =>
      text === undefined ||
      (attachmentId === undefined && placement !== "description"),
    { path: ["text"], message: "Text is allowed only for a new comment" },
  );

type Upload = {
  key: string;
  uploadUrl: string;
  headers: Record<string, string>;
  expiresAt: string;
};

function taskAttachmentPath(taskId: string): string {
  return `/api/task-attachment/${encodeURIComponent(taskId)}`;
}

function attachmentPath(taskId: string, attachmentId: string): string {
  return `${taskAttachmentPath(taskId)}/${encodeURIComponent(attachmentId)}`;
}

export function registerAttachmentTools(
  registerTool: RegisterTool,
  client: ToolClient,
): void {
  registerTool(
    "list_task_attachments",
    {
      ...readOnly,
      description:
        "List attachments on a task with their current filenames, types and sizes.",
      inputSchema: taskInput,
    },
    ({ taskId }) =>
      run(() => client.json(taskAttachmentPath(taskId), { method: "GET" })),
  );

  registerTool(
    "prepare_task_attachment_upload",
    {
      description:
        "Prepare a signed PUT for a task attachment. Send the raw file using the returned headers and an exact Content-Length matching size. Keep the URL secret, then finalize with the returned key. New uploads default to a comment. For a replacement, provide attachmentId and omit placement.",
      inputSchema: prepareInput,
    },
    ({ taskId, attachmentId, placement = "comment", ...file }) =>
      run(async () => {
        const path = attachmentId
          ? `${attachmentPath(taskId, attachmentId)}/upload`
          : `/api/task/image-upload/${encodeURIComponent(taskId)}`;
        const body = attachmentId
          ? file
          : { ...file, surface: placement, embed: true };
        const { key, uploadUrl, headers, expiresAt } =
          await client.json<Upload>(path, {
            method: "PUT",
            body: JSON.stringify(body),
          });
        return { key, method: "PUT", url: uploadUrl, headers, expiresAt };
      }),
  );

  registerTool(
    "finalize_task_attachment_upload",
    {
      description:
        "After a successful PUT, finalize with the same file metadata, key and placement. New uploads embed in a comment by default or append to the description. Only new comments accept text. For a replacement, supply attachmentId and omit placement and text. Existing card labels stay the same. If verification is in progress, retry with the same input. Discard the signed PUT URL after success.",
      inputSchema: finalizeInput,
    },
    ({ taskId, attachmentId, placement = "comment", text, ...file }) =>
      run(() =>
        attachmentId
          ? client.json(attachmentPath(taskId, attachmentId), {
              method: "PUT",
              body: JSON.stringify(file),
            })
          : client.json(taskAttachmentPath(taskId), {
              method: "POST",
              body: JSON.stringify({ ...file, placement, text }),
            }),
      ),
  );

  registerTool(
    "get_task_attachment_download_url",
    {
      ...readOnly,
      description:
        "Return a signed GET URL and current file metadata. Download directly from storage. Keep the URL secret. It can expire before expiresAt if the signing credentials expire.",
      inputSchema: attachmentInput,
    },
    ({ taskId, attachmentId }) =>
      run(() =>
        client.json(`${attachmentPath(taskId, attachmentId)}/download`, {
          method: "GET",
        }),
      ),
  );

  registerTool(
    "delete_task_attachment",
    {
      description:
        "Delete a task attachment and remove its supported embeds from the owning task. If a reference cannot be edited or safely removed, the API reports a conflict and leaves the task unchanged.",
      inputSchema: attachmentInput,
    },
    ({ taskId, attachmentId }) =>
      run(() =>
        client.json(attachmentPath(taskId, attachmentId), { method: "DELETE" }),
      ),
  );
}
