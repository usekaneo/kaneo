import { HTTPException } from "hono/http-exception";
import db from "../../database";
import { createPrivateObjectDownloadUrl } from "../../storage/s3";
import {
  type AttachmentAccess,
  lockAttachment,
  lockTaskAttachmentScope,
} from "./lock-task-attachment-scope";

export async function createAttachmentDownload(
  access: AttachmentAccess,
  attachmentId: string,
) {
  const asset = await db.transaction(async (tx) => {
    const scope = await lockTaskAttachmentScope(tx, access, {
      action: "read",
      lock: "share",
    });
    return lockAttachment(tx, scope, attachmentId, "share");
  });
  // Signing can fetch credentials, so it holds no connection or locks.
  const signed = await createPrivateObjectDownloadUrl(
    asset.objectKey,
    asset.filename,
  ).catch(() => {
    throw new HTTPException(503, { message: "Storage is unavailable." });
  });
  return {
    method: "GET" as const,
    ...signed,
    filename: asset.filename,
    mimeType: asset.mimeType,
    size: asset.size,
  };
}
