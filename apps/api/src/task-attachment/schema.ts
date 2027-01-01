import { z } from "../openapi";

export const attachmentTaskParam = z.object({ id: z.string() });
export const attachmentParam = attachmentTaskParam.extend({
  attachmentId: z.string(),
});

// Rendered into Markdown and signed headers, so no line breaks or controls.
const fileText = z
  .string()
  .max(255)
  .refine((value) => value.trim() !== "", "Required")
  .refine(
    (value) => !/[\p{Cc}\u2028\u2029]/u.test(value),
    "Line breaks and control characters are not allowed",
  );

export const attachmentFileBody = z.object({
  filename: fileText,
  contentType: fileText,
  size: z.number().int().positive().openapi({ description: "Exact bytes." }),
});

const uploadKey = z
  .string()
  .min(1)
  .openapi({ description: "The key returned when the URL was issued." });

export const finalizeAttachmentBody = attachmentFileBody
  .extend({
    key: uploadKey,
    placement: z
      .enum(["comment", "description"])
      .optional()
      .openapi({ description: "Defaults to comment." }),
    text: z.string().max(10_000).optional().openapi({
      description: "Comment text above the attachment. Comment placement only.",
    }),
  })
  .refine(
    (body) => body.text === undefined || body.placement !== "description",
    { path: ["text"], message: "Text is only allowed with a comment" },
  );

// Strict: a replacement keeps its placement and adds no text.
export const replaceAttachmentBody = z.strictObject({
  ...attachmentFileBody.shape,
  key: uploadKey,
});
