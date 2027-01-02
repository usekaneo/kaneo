import { sign, verify } from "hono/jwt";
import { z } from "zod";
import { resolveAuthSecret } from "../utils/auth-secret";
import type { Upload } from "./storage-backend";

export const UPLOAD_TOKEN_HEADER = "X-Kaneo-Upload-Token";

// AUTH_SECRET signs other tokens too. The purpose keeps them apart.
const uploadTokenSchema = z.object({
  purpose: z.literal("storage-upload"),
  key: z.string(),
  contentType: z.string(),
  size: z.number(),
});

export function signUploadToken(
  { key, contentType, size }: Upload,
  ttlSeconds: number,
) {
  return sign(
    {
      purpose: "storage-upload",
      key,
      contentType,
      size,
      exp: Math.floor(Date.now() / 1000) + ttlSeconds,
    },
    resolveAuthSecret(),
    "HS256",
  );
}

export async function readUploadToken(token: string): Promise<Upload> {
  return uploadTokenSchema.parse(
    await verify(token, resolveAuthSecret(), "HS256"),
  );
}
