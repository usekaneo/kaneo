import { eq } from "drizzle-orm";
import { HTTPException } from "hono/http-exception";
import { assetTable } from "../../database/schema";
import { isRetiredKey } from "../../storage/cleanup-assets";
import { withVerifiedStorageObject } from "../../storage/cleanup-queue";
import {
  assertTaskImageKeyMatchesContext,
  isImageContentType,
} from "../../storage/s3";
import {
  type AttachmentAccess,
  type AttachmentScope,
  lockTaskAttachmentScope,
  type Transaction,
} from "./lock-task-attachment-scope";
import { verifyUploadedAttachment } from "./verify-uploaded-attachment";

type Asset = typeof assetTable.$inferSelect;

/**
 * Records a verified upload, or returns the unchanged asset on an exact retry.
 * `onInsert` runs only for the insert, inside its transaction.
 */
export function finalizeTaskUpload<Written = undefined>({
  access,
  key,
  file,
  surface,
  embed,
  onInsert,
}: {
  access: AttachmentAccess;
  key: string;
  file: { filename: string; contentType: string; size: number };
  surface: "description" | "comment";
  embed?: boolean;
  onInsert?: (
    tx: Transaction,
    asset: Asset,
    scope: AttachmentScope,
  ) => Promise<Written>;
}): Promise<{ asset: Asset; written?: Written }> {
  let scope: AttachmentScope;
  return withVerifiedStorageObject<
    { contentType: string; size: number },
    { asset: Asset; written?: Written }
  >(
    key,
    () => verifyUploadedAttachment(key, file),
    async (tx, uploaded) => {
      const [asset] = await tx
        .insert(assetTable)
        .values({
          ...scope,
          objectKey: key,
          filename: file.filename,
          mimeType: uploaded.contentType,
          size: uploaded.size,
          kind: isImageContentType(uploaded.contentType)
            ? "image"
            : "attachment",
          surface,
          createdBy: access.userId,
        })
        .returning();
      if (!asset)
        throw new HTTPException(500, { message: "Failed to save asset" });
      return { asset, written: await onInsert?.(tx, asset, scope) };
    },
    async (tx, lock) => {
      scope = await lockTaskAttachmentScope(tx, access, {
        action: "update",
        lock,
      });
      if (
        !assertTaskImageKeyMatchesContext(key, { ...scope, surface, embed })
      ) {
        throw new HTTPException(400, {
          message: "Image upload key does not match the task context.",
        });
      }
      const [existing] = await tx
        .select()
        .from(assetTable)
        .where(eq(assetTable.objectKey, key));
      if (!existing) {
        if (await isRetiredKey(tx, key))
          throw new HTTPException(409, {
            message: "This upload key was retired. Prepare a new upload.",
          });
        return;
      }
      if (
        existing.taskId !== scope.taskId ||
        existing.projectId !== scope.projectId ||
        existing.workspaceId !== scope.workspaceId ||
        existing.surface !== surface ||
        existing.createdBy !== access.userId
      ) {
        throw new HTTPException(400, {
          message: "Image upload key does not match the task context.",
        });
      }
      if (
        existing.filename !== file.filename ||
        existing.size !== file.size ||
        existing.mimeType.toLowerCase() !== file.contentType.toLowerCase()
      ) {
        throw new HTTPException(400, {
          message: "The upload was already finalized with other file details.",
        });
      }
      return { result: { asset: existing } };
    },
  );
}
