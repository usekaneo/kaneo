import { HTTPException } from "hono/http-exception";
import type { assetTable } from "../../database/schema";
import { isImageContentType } from "../../storage/s3";
import { findAssetReferences } from "./find-asset-references";
import type { Transaction } from "./lock-task-attachment-scope";

type Asset = typeof assetTable.$inferSelect;

// The embed markup stays in place, so an image must remain an image.
export function assertSameKind(asset: Asset, contentType: string) {
  if ((asset.kind === "image") !== isImageContentType(contentType))
    throw new HTTPException(400, {
      message:
        "An image can only be replaced by an image, and a file by a file.",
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
