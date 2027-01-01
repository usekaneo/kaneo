import { asc } from "drizzle-orm";
import db from "../../database";
import { assetTable } from "../../database/schema";
import { serializeAttachment } from "../serialize-attachment";
import {
  type AttachmentAccess,
  lockTaskAttachmentScope,
  scopedAttachments,
} from "./lock-task-attachment-scope";

export function listTaskAttachments(access: AttachmentAccess, apiUrl: string) {
  return db.transaction(async (tx) => {
    const scope = await lockTaskAttachmentScope(tx, access, {
      action: "read",
      lock: "share",
    });
    const attachments = await tx
      .select()
      .from(assetTable)
      .where(scopedAttachments(scope))
      .orderBy(asc(assetTable.createdAt), asc(assetTable.id));
    return attachments.map((asset) => serializeAttachment(asset, apiUrl));
  });
}
