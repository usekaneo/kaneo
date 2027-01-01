import { HTTPException } from "hono/http-exception";
import type { assetTable } from "../../database/schema";
import { isImageContentType } from "../../storage/s3";
import { findAssetReferences } from "./find-asset-references";
import type { Transaction } from "./lock-task-attachment-scope";

type Asset = typeof assetTable.$inferSelect;

function mediaKind(contentType: string) {
  if (isImageContentType(contentType)) return "image";
  return contentType.toLowerCase().startsWith("video/") ? "video" : "file";
}

// The embed stays as it is, and its markup and MIME type pick what shows it.
export function assertSameKind(asset: Asset, contentType: string) {
  if (mediaKind(asset.mimeType) !== mediaKind(contentType))
    throw new HTTPException(400, {
      message:
        "An image can only be replaced by an image, a video by a video, and another file by another file.",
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
