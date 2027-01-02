import type { assetTable } from "../database/schema";
import { normalizeApiServerUrl } from "../utils/openapi-spec";

// The public address, never the request's: HTTP MCP calls the API on loopback,
// and these URLs are saved in descriptions and comments.
export const attachmentApiUrl = () =>
  normalizeApiServerUrl(process.env.KANEO_API_URL || "http://localhost:1337");

// Lists the public fields. The storage row, and its key, never leave the API.
export function serializeAttachment(
  asset: typeof assetTable.$inferSelect,
  apiUrl: string,
) {
  return {
    id: asset.id,
    taskId: asset.taskId as string,
    filename: asset.filename,
    mimeType: asset.mimeType,
    size: asset.size,
    kind: asset.kind,
    surface: asset.surface,
    createdBy: asset.createdBy,
    createdAt: asset.createdAt.toISOString(),
    url: `${apiUrl}/asset/${asset.id}`,
  };
}
