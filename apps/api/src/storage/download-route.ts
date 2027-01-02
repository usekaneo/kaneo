import type { OpenAPIHono } from "@hono/zod-openapi";
import { HTTPException } from "hono/http-exception";
import type { ApiEnvironment } from "../api-environment";
import { createRoute, errorResponse } from "../openapi";
import { buildContentDisposition } from "../utils/content-disposition";
import { describeStorageError } from "./describe-storage-error";
import { DOWNLOAD_TOKEN_HEADER, readDownloadToken } from "./download-token";
import { isMissingObjectError } from "./head-uploaded-object";
import { getPrivateObject } from "./s3";

/** Serves signed downloads from stores that clients cannot reach themselves. */
export function registerStorageDownloadRoute(api: OpenAPIHono<ApiEnvironment>) {
  api.openapi(
    createRoute({
      method: "get",
      operationId: "downloadStorageObject",
      path: "/storage/download",
      summary: "Download a file with a signed token",
      // Clients use the returned URL and headers as is, like a presigned S3 URL.
      hide: true,
      security: [],
      responses: {
        200: {
          description: "The file",
          content: { "*/*": { schema: { type: "string", format: "binary" } } },
        },
        403: errorResponse("Invalid or expired download token"),
        404: errorResponse("File not found"),
        503: errorResponse("The file could not be read"),
      },
    }),
    async (c) => {
      const token = c.req.header(DOWNLOAD_TOKEN_HEADER) ?? "";
      const { key, filename } = await readDownloadToken(token).catch(() => {
        throw new HTTPException(403, {
          message: "Invalid or expired download token",
        });
      });
      const object = await getPrivateObject(key).catch((error) => {
        if (isMissingObjectError(error))
          throw new HTTPException(404, { message: "File not found" });
        console.error("Unable to read file:", describeStorageError(error));
        throw new HTTPException(503, { message: "The file could not be read" });
      });
      return new Response(object.body as BodyInit, {
        headers: {
          "Cache-Control": "private, no-store",
          "Content-Disposition": buildContentDisposition(filename, false),
          "Content-Length": object.contentLength?.toString() || "",
          "Content-Type": "application/octet-stream",
          "X-Content-Type-Options": "nosniff",
        },
      });
    },
  );
}
