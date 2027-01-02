import { Readable } from "node:stream";
import type { ReadableStream } from "node:stream/web";
import type { OpenAPIHono } from "@hono/zod-openapi";
import { HTTPException } from "hono/http-exception";
import type { ApiEnvironment } from "../api-environment";
import { createRoute, errorResponse } from "../openapi";
import { describeStorageError } from "./describe-storage-error";
import { getObjectStore } from "./object-store";
import { writeObject } from "./proxied-backend";
import { readUploadToken, UPLOAD_TOKEN_HEADER } from "./upload-token";

/** Receives uploads for stores that clients cannot reach themselves. */
export function registerStorageUploadRoute(api: OpenAPIHono<ApiEnvironment>) {
  api.openapi(
    createRoute({
      method: "put",
      operationId: "uploadStorageObject",
      path: "/storage/upload",
      summary: "Upload a file with a signed token",
      // Clients use the returned URL and headers as is, like a presigned S3 URL.
      hide: true,
      security: [],
      responses: {
        204: { description: "File stored" },
        400: errorResponse("The body does not have the declared size"),
        403: errorResponse("Invalid or expired upload token"),
        503: errorResponse("The file could not be stored"),
      },
    }),
    async (c) => {
      const token = c.req.header(UPLOAD_TOKEN_HEADER) ?? "";
      const upload = await readUploadToken(token).catch(() => {
        throw new HTTPException(403, {
          message: "Invalid or expired upload token",
        });
      });
      const body = c.req.raw.body as ReadableStream | null;
      // Node never delivers more bytes than Content-Length announces.
      if (!body || Number(c.req.header("Content-Length")) !== upload.size) {
        throw new HTTPException(400, {
          message: "The body does not have the declared size",
        });
      }
      try {
        const store = getObjectStore();
        if (!store) throw new Error("Uploads do not pass through Kaneo.");
        await writeObject(store, upload, Readable.fromWeb(body));
      } catch (error) {
        console.error("Unable to store upload:", describeStorageError(error));
        throw new HTTPException(503, {
          message: "The file could not be stored",
        });
      }
      return c.body(null, 204);
    },
  );
}
