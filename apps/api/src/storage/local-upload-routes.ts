import type { OpenAPIHono } from "@hono/zod-openapi";
import { HTTPException } from "hono/http-exception";
import type { ApiEnvironment } from "../api-environment";
import { createRoute, errorResponse, z } from "../openapi";
import { verifyLocalUploadClaim, writeLocalObject } from "./local";
import { getStorageBackend, resolveLocalStorageConfig } from "./s3";

const localUploadQuery = z.object({
  key: z.string().min(1),
  contentType: z.string().min(1),
  size: z.coerce.number().int().positive(),
  expires: z.coerce.number().int().positive(),
  signature: z.string().min(1),
});

export function registerLocalUploadRoutes(
  api: OpenAPIHono<ApiEnvironment>,
  rateLimitResponse: { $ref: string },
) {
  api.openapi(
    createRoute({
      method: "put",
      operationId: "uploadLocalStorageObject",
      path: "/storage/local-upload",
      tags: ["Assets"],
      summary: "Upload to local storage",
      description:
        "Store an uploaded file on local disk. Only available when STORAGE_BACKEND=local, and only with the short-lived signed URL issued by an upload route.",
      security: [],
      request: { query: localUploadQuery },
      responses: {
        204: { description: "The file was stored" },
        400: errorResponse("The upload does not match its signed claim"),
        403: errorResponse("The signed upload URL is invalid or expired"),
        404: errorResponse("Local storage is not enabled"),
        429: rateLimitResponse,
        503: errorResponse("Local storage is not configured"),
      },
    }),
    async (c) => {
      let backend: ReturnType<typeof getStorageBackend>;
      try {
        backend = getStorageBackend();
      } catch {
        throw new HTTPException(503, {
          message: "Storage is not configured",
        });
      }
      if (backend !== "local") {
        throw new HTTPException(404, { message: "Not found" });
      }

      const { key, contentType, size, expires, signature } =
        c.req.valid("query");
      const claim = { key, contentType, size, expiresAt: expires };
      let valid = false;
      try {
        valid = verifyLocalUploadClaim(claim, signature);
      } catch {
        throw new HTTPException(503, {
          message: "Storage is not configured",
        });
      }
      if (!valid) {
        throw new HTTPException(403, {
          message: "Signed upload URL is invalid or expired",
        });
      }

      const declaredLength = c.req.header("content-length");
      if (declaredLength !== undefined && Number(declaredLength) !== size) {
        throw new HTTPException(400, {
          message: "Upload does not match the declared size",
        });
      }
      const declaredType = c.req
        .header("content-type")
        ?.split(";")[0]
        ?.trim()
        .toLowerCase();
      if (declaredType && declaredType !== contentType.toLowerCase()) {
        throw new HTTPException(400, {
          message: "Upload does not match the declared content type",
        });
      }

      try {
        await writeLocalObject(
          resolveLocalStorageConfig(),
          claim,
          c.req.raw.body,
        );
      } catch (error) {
        const message =
          error instanceof Error ? error.message : "Upload failed";
        throw new HTTPException(
          message.startsWith("Local storage is not configured") ? 503 : 400,
          { message },
        );
      }
      return c.body(null, 204);
    },
  );
}
