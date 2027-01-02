import { z } from "../openapi";

const isoDateTime = z.string().openapi({ format: "date-time" });

export const attachmentSchema = z
  .object({
    id: z.string(),
    taskId: z.string(),
    filename: z.string(),
    mimeType: z.string(),
    size: z.number(),
    kind: z.string(),
    surface: z.string(),
    createdBy: z.string().nullable(),
    createdAt: isoDateTime,
    url: z.string().openapi({ description: "Stable address of the file." }),
  })
  .openapi("TaskAttachment");

export const attachmentListSchema = z
  .array(attachmentSchema)
  .openapi("TaskAttachmentList");

export const finalizedAttachmentSchema = z
  .object({ attachment: attachmentSchema, commentId: z.string().optional() })
  .openapi("FinalizedTaskAttachment");

export const attachmentDownloadSchema = z
  .object({
    method: z.literal("GET"),
    url: z.string().openapi({
      description:
        "Signed URL. Anyone holding it and the headers can read the file.",
    }),
    headers: z.record(z.string(), z.string()).openapi({
      description: "Headers that must accompany the download request.",
    }),
    expiresAt: isoDateTime,
    filename: z.string(),
    mimeType: z.string(),
    size: z.number(),
  })
  .openapi("TaskAttachmentDownload");

export const deletedAttachmentSchema = z
  .object({
    attachment: attachmentSchema,
    descriptionChanged: z.boolean(),
    updatedCommentIds: z.array(z.string()),
    deletedCommentIds: z.array(z.string()),
  })
  .openapi("DeletedTaskAttachment");
