import { HTTPException } from "hono/http-exception";
import db from "../../database";
import { createTaskImageUploadUrl } from "../../storage/s3";
import { objectKeyVersion } from "../replacement-key";
import { assertReferencesEditable, assertSameKind } from "./assert-replaceable";
import { assertUploadAllowed } from "./assert-upload-allowed";
import {
  type AttachmentAccess,
  lockAttachment,
  lockTaskAttachmentScope,
} from "./lock-task-attachment-scope";

export async function createReplacementUpload(
  access: AttachmentAccess,
  attachmentId: string,
  file: { filename: string; contentType: string; size: number },
) {
  assertUploadAllowed(file.contentType, file.size);
  const { scope, asset } = await db.transaction(async (tx) => {
    const scope = await lockTaskAttachmentScope(tx, access, {
      action: "update",
      lock: "share",
    });
    const asset = await lockAttachment(tx, scope, attachmentId, "share");
    assertSameKind(asset, file.contentType);
    await assertReferencesEditable(tx, asset, access.userId);
    return { scope, asset };
  });
  // Signing can fetch credentials, so it holds no connection or locks.
  return createTaskImageUploadUrl({
    ...scope,
    ...file,
    surface: "description",
    replacement: {
      attachmentId,
      version: objectKeyVersion(asset.objectKey),
    },
  }).catch(() => {
    throw new HTTPException(503, { message: "Storage is unavailable." });
  });
}
