import { HTTPException } from "hono/http-exception";
import type { assetTable } from "../../database/schema";
import { isImageContentType } from "../../storage/s3";
import { findAssetReferences } from "./find-asset-references";
import type { Transaction } from "./lock-task-attachment-scope";

type Asset = typeof assetTable.$inferSelect;

function mediaKind(contentType: string) {
  const type = contentType.toLowerCase();
  if (isImageContentType(type)) return "image";
  return type.startsWith("video/") ? type : "file";
}

// The embed stays as it is. Its markup picks what shows the file, and browsers
// decide from its MIME type whether to play a video at all.
export function assertSameKind(asset: Asset, contentType: string) {
  if (mediaKind(asset.mimeType) !== mediaKind(contentType))
    throw new HTTPException(400, {
      message:
        "An image can only be replaced by an image, a video by a video of the same type, and another file by another file.",
    });
}

// Replacing changes what every reference shows, so all must be editable.
export async function assertReferencesEditable(
  tx: Transaction,
  asset: Asset,
  userId: string,
) {
  const { blocked } = await findAssetReferences(
    tx,
    asset.taskId as string,
    asset.id,
    userId,
  );
  if (blocked.length)
    throw new HTTPException(403, {
      message: `The attachment is referenced by ${blocked[0]}, which you cannot edit.`,
    });
}
