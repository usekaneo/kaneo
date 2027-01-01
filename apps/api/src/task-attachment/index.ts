import type { Context } from "hono";
import { requireEntitlement } from "../billing/require-entitlement-middleware";
import {
  apiRouter,
  type BaseVariables,
  createRoute,
  errorResponse,
  jsonResponse,
} from "../openapi";
import { imageUploadSchema } from "../task/response";
import { requireWorkspacePermission } from "../utils/require-workspace-permission";
import { workspaceAccess } from "../utils/workspace-access-middleware";
import { createAttachmentDownload } from "./controllers/create-attachment-download";
import { createReplacementUpload } from "./controllers/create-replacement-upload";
import { deleteTaskAttachment } from "./controllers/delete-task-attachment";
import { finalizeTaskAttachment } from "./controllers/finalize-task-attachment";
import { listTaskAttachments } from "./controllers/list-task-attachments";
import { replaceTaskAttachment } from "./controllers/replace-task-attachment";
import {
  attachmentDownloadSchema,
  attachmentListSchema,
  attachmentSchema,
  deletedAttachmentSchema,
  finalizedAttachmentSchema,
} from "./response";
import {
  attachmentFileBody,
  attachmentParam,
  attachmentTaskParam,
  finalizeAttachmentBody,
  replaceAttachmentBody,
} from "./schema";
import { attachmentApiUrl } from "./serialize-attachment";

type Variables = BaseVariables & { workspaceId: string };

const accessOf = (c: Context<{ Variables: Variables }>, taskId: string) => ({
  taskId,
  workspaceId: c.get("workspaceId"),
  userId: c.get("userId"),
});

const commonErrors = {
  401: errorResponse("Missing or invalid authentication"),
  403: errorResponse("No access to the project, or missing permission"),
  404: errorResponse("Task or attachment not found"),
  409: errorResponse(
    "The task or attachment changed, or the change is blocked",
  ),
};
const planExpired = errorResponse("The workspace's plan has expired");

const listRoute = createRoute({
  method: "get",
  operationId: "listTaskAttachments",
  path: "/{id}",
  tags: ["Task Attachments"],
  summary: "List task attachments",
  description:
    "List the files attached to a task's description and comments. Read each one with its download route.",
  middleware: [
    workspaceAccess.fromTask(),
    requireWorkspacePermission({ task: ["read"] }),
  ] as const,
  request: { params: attachmentTaskParam },
  responses: {
    200: jsonResponse("The task's attachments", attachmentListSchema),
    ...commonErrors,
  },
});

const downloadRoute = createRoute({
  method: "get",
  operationId: "getTaskAttachmentDownloadUrl",
  path: "/{id}/{attachmentId}/download",
  tags: ["Task Attachments"],
  summary: "Create attachment download URL",
  description:
    "Get a short-lived signed URL that downloads the file from storage. The URL is a credential until it expires.",
  middleware: [
    workspaceAccess.fromTask(),
    requireWorkspacePermission({ task: ["read"] }),
  ] as const,
  request: { params: attachmentParam },
  responses: {
    200: jsonResponse("The signed download", attachmentDownloadSchema),
    ...commonErrors,
    503: errorResponse("Storage is unavailable"),
  },
});

const prepareReplacementRoute = createRoute({
  method: "put",
  operationId: "createTaskAttachmentReplacementUpload",
  path: "/{id}/{attachmentId}/upload",
  tags: ["Task Attachments"],
  summary: "Create attachment replacement upload URL",
  description:
    "Get a presigned URL for new bytes of an attachment. PUT them to it with the returned headers and an exact Content-Length, then call the replace route. An image can only be replaced by an image, a video by a video, and another file by another file.",
  middleware: [
    workspaceAccess.fromTask(),
    requireWorkspacePermission({ task: ["update"] }),
    requireEntitlement,
  ] as const,
  request: {
    params: attachmentParam,
    body: {
      required: true,
      content: { "application/json": { schema: attachmentFileBody } },
    },
  },
  responses: {
    200: jsonResponse("The presigned upload", imageUploadSchema),
    400: errorResponse("Invalid file, or the kind would change"),
    402: planExpired,
    ...commonErrors,
    503: errorResponse("Storage is unavailable"),
  },
});

const replaceRoute = createRoute({
  method: "put",
  operationId: "replaceTaskAttachment",
  path: "/{id}/{attachmentId}",
  tags: ["Task Attachments"],
  summary: "Replace attachment",
  description:
    "Point an attachment at a verified replacement upload. Its URL and embeds stay. Repeating the same request is safe.",
  middleware: [
    workspaceAccess.fromTask(),
    requireWorkspacePermission({ task: ["update"] }),
    requireEntitlement,
  ] as const,
  request: {
    params: attachmentParam,
    body: {
      required: true,
      content: { "application/json": { schema: replaceAttachmentBody } },
    },
  },
  responses: {
    200: jsonResponse("The attachment", attachmentSchema),
    400: errorResponse("Invalid upload, wrong key or changed metadata"),
    402: planExpired,
    ...commonErrors,
    503: errorResponse(
      "Storage is unavailable, or verification is in progress. Retry.",
    ),
  },
});

const finalizeRoute = createRoute({
  method: "post",
  operationId: "finalizeTaskAttachment",
  path: "/{id}",
  tags: ["Task Attachments"],
  summary: "Finalize and embed attachment",
  description:
    "Record an upload prepared with embed=true and add it to a new comment or to the end of the description. Repeating the same request is safe and returns the attachment without adding it again.",
  middleware: [
    workspaceAccess.fromTask(),
    requireWorkspacePermission({ task: ["update"] }),
    requireEntitlement,
  ] as const,
  request: {
    params: attachmentTaskParam,
    body: {
      required: true,
      content: { "application/json": { schema: finalizeAttachmentBody } },
    },
  },
  responses: {
    200: jsonResponse("The embedded attachment", finalizedAttachmentSchema),
    400: errorResponse(
      "Invalid upload, wrong key, changed metadata or comment too long",
    ),
    402: planExpired,
    ...commonErrors,
    503: errorResponse(
      "Storage is unavailable, or verification is in progress. Retry.",
    ),
  },
});

const deleteRoute = createRoute({
  method: "delete",
  operationId: "deleteTaskAttachment",
  path: "/{id}/{attachmentId}",
  tags: ["Task Attachments"],
  summary: "Delete attachment",
  description:
    "Remove the attachment's embeds from the task description and your own comments, then delete the file. Changes nothing if it is referenced anywhere else in the task. Links in other tasks are not considered.",
  middleware: [
    workspaceAccess.fromTask(),
    requireWorkspacePermission({ task: ["update"] }),
  ] as const,
  request: { params: attachmentParam },
  responses: {
    200: jsonResponse("What was removed", deletedAttachmentSchema),
    ...commonErrors,
  },
});

const taskAttachment = apiRouter<Variables>()
  .openapi(listRoute, async (c) =>
    c.json(
      await listTaskAttachments(
        accessOf(c, c.req.valid("param").id),
        attachmentApiUrl(),
      ),
      200,
    ),
  )
  .openapi(downloadRoute, async (c) => {
    const { id, attachmentId } = c.req.valid("param");
    c.header("Cache-Control", "no-store");
    return c.json(
      await createAttachmentDownload(accessOf(c, id), attachmentId),
      200,
    );
  })
  .openapi(prepareReplacementRoute, async (c) => {
    const { id, attachmentId } = c.req.valid("param");
    c.header("Cache-Control", "no-store");
    return c.json(
      await createReplacementUpload(
        accessOf(c, id),
        attachmentId,
        c.req.valid("json"),
      ),
      200,
    );
  })
  .openapi(replaceRoute, async (c) => {
    const { id, attachmentId } = c.req.valid("param");
    return c.json(
      await replaceTaskAttachment(
        accessOf(c, id),
        attachmentId,
        c.req.valid("json"),
        attachmentApiUrl(),
      ),
      200,
    );
  })
  .openapi(finalizeRoute, async (c) =>
    c.json(
      await finalizeTaskAttachment(
        accessOf(c, c.req.valid("param").id),
        c.req.valid("json"),
        attachmentApiUrl(),
      ),
      200,
    ),
  )
  .openapi(deleteRoute, async (c) => {
    const { id, attachmentId } = c.req.valid("param");
    return c.json(
      await deleteTaskAttachment(
        accessOf(c, id),
        attachmentId,
        attachmentApiUrl(),
      ),
      200,
    );
  });

export default taskAttachment;
