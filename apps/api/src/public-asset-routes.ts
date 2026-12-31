import type { OpenAPIHono } from "@hono/zod-openapi";
import { eq, sql } from "drizzle-orm";
import { HTTPException } from "hono/http-exception";
import type { ApiEnvironment } from "./api-environment";
import db, { schema } from "./database";
import { createRoute, errorResponse, z } from "./openapi";
import { getPrivateObject } from "./storage/s3";
import getAvatar from "./user/controllers/get-avatar";
import {
  authorizeAssetAccess,
  isPublicAsset,
} from "./utils/authorize-asset-access";

const SAFE_INLINE_ASSET_TYPES = new Set([
  "image/apng",
  "image/avif",
  "image/gif",
  "image/heic",
  "image/heif",
  "image/jpeg",
  "image/jpg",
  "image/png",
  "image/webp",
]);

const PLAYABLE_VIDEO_TYPES = new Set(["video/mp4", "video/webm"]);

const SINGLE_BYTE_RANGE = /^bytes=(?:\d+-\d*|-\d+)$/;

function buildContentDisposition(filename: string, inline: boolean) {
  const normalized = filename
    .normalize("NFC")
    .replace(/[\r\n"]/g, "")
    .trim();
  const safeFilename = normalized || "file";
  const asciiFallback =
    safeFilename
      .normalize("NFKD")
      .replace(/[\u0300-\u036f]/g, "")
      .replace(/[\\/]/g, "-")
      .replace(/[^\x20-\x7E]+/g, "_")
      .replace(/\s+/g, " ")
      .trim() || "file";
  const encodedFilename = encodeURIComponent(safeFilename).replace(
    /['()*]/g,
    (char) => `%${char.charCodeAt(0).toString(16).toUpperCase()}`,
  );

  const disposition = inline ? "inline" : "attachment";
  return `${disposition}; filename="${asciiFallback}"; filename*=UTF-8''${encodedFilename}`;
}

export function registerPublicAssetRoutes(
  api: OpenAPIHono<ApiEnvironment>,
  rateLimitResponse: { $ref: string },
) {
  api.openapi(
    createRoute({
      method: "get",
      operationId: "getAsset",
      path: "/asset/{id}",
      tags: ["Assets"],
      summary: "Download asset",
      description:
        "Download an uploaded asset. Readable without signing in only when it belongs to a public project; image types are served inline, everything else as an attachment. MP4 and WebM videos keep their content type and accept a single byte range.",
      security: [],
      request: { params: z.object({ id: z.string() }) },
      responses: {
        200: {
          description: "The requested asset binary stream",
          content: { "*/*": { schema: { type: "string", format: "binary" } } },
        },
        206: {
          description: "The requested byte range of a video",
          content: { "*/*": { schema: { type: "string", format: "binary" } } },
        },
        304: { description: "Not modified" },
        403: errorResponse(
          "Staged upload owned by another user, or no access to the asset's project",
        ),
        404: errorResponse("Asset not found"),
        416: errorResponse("The byte range is outside the video"),
        429: rateLimitResponse,
      },
    }),
    async (c) => {
      const { id } = c.req.param();
      const [asset] = await db
        .select({
          id: schema.assetTable.id,
          objectKey: schema.assetTable.objectKey,
          mimeType: schema.assetTable.mimeType,
          filename: schema.assetTable.filename,
          surface: schema.assetTable.surface,
          createdBy: schema.assetTable.createdBy,
          size: schema.assetTable.size,
          workspaceId: schema.assetTable.workspaceId,
          projectId: schema.assetTable.projectId,
          isPublic: schema.projectTable.isPublic,
          workspaceArchived: sql<boolean>`${schema.workspaceTable.archivedAt} is not null`,
        })
        .from(schema.assetTable)
        .innerJoin(
          schema.projectTable,
          eq(schema.assetTable.projectId, schema.projectTable.id),
        )
        .innerJoin(
          schema.workspaceTable,
          eq(schema.projectTable.workspaceId, schema.workspaceTable.id),
        )
        .where(eq(schema.assetTable.id, id))
        .limit(1);

      if (!asset) {
        throw new HTTPException(404, { message: "Asset not found" });
      }

      await authorizeAssetAccess(c, asset);

      const rangeHeader = c.req.header("Range");
      const range =
        PLAYABLE_VIDEO_TYPES.has(asset.mimeType.toLowerCase()) &&
        rangeHeader &&
        SINGLE_BYTE_RANGE.test(rangeHeader)
          ? rangeHeader
          : undefined;

      try {
        const object = await getPrivateObject(asset.objectKey, range);
        const storedContentType =
          (object.contentType || asset.mimeType)
            .toLowerCase()
            .split(";")[0]
            ?.trim() ?? "";
        const inline = SAFE_INLINE_ASSET_TYPES.has(storedContentType);
        const playable = PLAYABLE_VIDEO_TYPES.has(storedContentType);

        return new Response(object.body as BodyInit, {
          status: object.contentRange ? 206 : 200,
          headers: {
            ...(playable ? { "Accept-Ranges": "bytes" } : {}),
            ...(object.contentRange
              ? { "Content-Range": object.contentRange }
              : {}),
            "Cache-Control": isPublicAsset(asset)
              ? "public, max-age=300"
              : "private, max-age=120",
            "Content-Disposition": buildContentDisposition(
              asset.filename,
              inline,
            ),
            "Content-Length": object.contentLength?.toString() || "",
            // Players ignore the attachment disposition, so opening the file
            // still downloads it.
            "Content-Type":
              inline || playable
                ? storedContentType
                : "application/octet-stream",
            "X-Content-Type-Options": "nosniff",
            ETag: object.etag || "",
            "Last-Modified": object.lastModified?.toUTCString() || "",
          },
        });
      } catch (error) {
        if (error instanceof Error && error.name === "InvalidRange") {
          throw new HTTPException(416, {
            message: "Range not satisfiable",
            res: new Response(null, {
              status: 416,
              headers: { "Content-Range": `bytes */${asset.size}` },
            }),
          });
        }
        console.error("Failed to stream asset:", error);
        throw new HTTPException(404, { message: "Asset object not found" });
      }
    },
  );

  api.openapi(
    createRoute({
      method: "get",
      operationId: "getUserAvatar",
      path: "/user/avatar/{id}",
      tags: ["User"],
      summary: "Download avatar",
      description:
        "Download a user avatar by its avatar ID. Public, immutable, and cache-friendly: the id changes whenever the avatar is replaced.",
      security: [],
      request: { params: z.object({ id: z.string() }) },
      responses: {
        200: {
          description: "The avatar image",
          content: {
            "image/*": { schema: { type: "string", format: "binary" } },
          },
        },
        304: { description: "Not modified" },
        404: errorResponse("Avatar not found"),
      },
    }),
    async (c) => {
      const { id } = c.req.valid("param");
      const avatar = await getAvatar(id);

      if (!avatar) {
        throw new HTTPException(404, { message: "Avatar not found" });
      }

      const etag = `"${avatar.id}"`;
      if (c.req.header("If-None-Match") === etag) {
        return new Response(null, { status: 304, headers: { ETag: etag } });
      }

      return new Response(new Uint8Array(avatar.data) as BodyInit, {
        headers: {
          "Cache-Control": "public, max-age=31536000, immutable",
          "Content-Length": avatar.size.toString(),
          "Content-Type": avatar.mimeType,
          "X-Content-Type-Options": "nosniff",
          ETag: etag,
          "Last-Modified": avatar.updatedAt.toUTCString(),
        },
      });
    },
  );
}
