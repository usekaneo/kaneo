import { and, eq, ne } from "drizzle-orm";
import { HTTPException } from "hono/http-exception";
import { assetTable, jobLeaseTable } from "../../database/schema";
import {
  isRetiredKey,
  orphanLeaseName,
  retireObjectKey,
} from "../../storage/cleanup-assets";
import {
  queueStorageCleanup,
  withVerifiedStorageObject,
} from "../../storage/cleanup-queue";
import { replacementKeyVersion, objectKeyVersion } from "../replacement-key";
import { serializeAttachment } from "../serialize-attachment";
import { assertReferencesEditable, assertSameKind } from "./assert-replaceable";
import { assertUploadAllowed } from "./assert-upload-allowed";
import {
  type AttachmentAccess,
  lockAttachment,
  lockTaskAttachmentScope,
} from "./lock-task-attachment-scope";
import { verifyUploadedAttachment } from "./verify-uploaded-attachment";

type Asset = typeof assetTable.$inferSelect;

export async function replaceTaskAttachment(
  access: AttachmentAccess,
  attachmentId: string,
  {
    key: submittedKey,
    ...file
  }: { key: string; filename: string; contentType: string; size: number },
  apiUrl: string,
) {
  assertUploadAllowed(file.contentType, file.size);
  const key = submittedKey.trim();
  let current: Asset;
  const asset = await withVerifiedStorageObject<
    { contentType: string; size: number },
    Asset
  >(
    key,
    () => verifyUploadedAttachment(key, file),
    async (tx, uploaded) => {
      assertSameKind(current, uploaded.contentType);
      const [updated] = await tx
        .update(assetTable)
        .set({
          objectKey: key,
          filename: file.filename,
          mimeType: uploaded.contentType,
          size: uploaded.size,
        })
        .where(eq(assetTable.id, current.id))
        .returning();
      if (!updated)
        throw new HTTPException(500, { message: "Failed to save asset" });
      // A pending removal follows the asset, keeping its deadline.
      await tx
        .update(jobLeaseTable)
        .set({ name: orphanLeaseName(key) })
        .where(
          and(
            eq(jobLeaseTable.name, orphanLeaseName(current.objectKey)),
            eq(jobLeaseTable.owner, current.id),
          ),
        );
      await queueStorageCleanup(tx, [current.objectKey]);
      await retireObjectKey(tx, current.objectKey, current.id);
      return updated;
    },
    async (tx, lock) => {
      const scope = await lockTaskAttachmentScope(tx, access, {
        action: "update",
        lock,
      });
      current = await lockAttachment(tx, scope, attachmentId, lock);
      const version = replacementKeyVersion(key, { ...scope, attachmentId });
      if (!version)
        throw new HTTPException(400, {
          message: "Upload key does not match the attachment.",
        });
      if (current.objectKey === key) {
        if (
          current.filename !== file.filename ||
          current.size !== file.size ||
          current.mimeType.toLowerCase() !== file.contentType.toLowerCase()
        )
          throw new HTTPException(400, {
            message:
              "The upload was already finalized with other file details.",
          });
        return { result: current };
      }
      if (version !== objectKeyVersion(current.objectKey))
        throw new HTTPException(409, {
          message: "The attachment changed. Prepare a new upload.",
        });
      const [owner] = await tx
        .select({ id: assetTable.id })
        .from(assetTable)
        .where(
          and(eq(assetTable.objectKey, key), ne(assetTable.id, current.id)),
        );
      if (owner)
        throw new HTTPException(400, {
          message: "Upload key does not match the attachment.",
        });
      if (await isRetiredKey(tx, key))
        throw new HTTPException(409, {
          message: "This upload key was retired. Prepare a new upload.",
        });
      assertSameKind(current, file.contentType);
      await assertReferencesEditable(tx, current, access.userId);
    },
  );
  return serializeAttachment(asset, apiUrl);
}
