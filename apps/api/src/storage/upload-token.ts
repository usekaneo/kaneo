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
  expiresAt: Date,
) {
  return sign(
    {
      purpose: "storage-upload",
      key,
      contentType,
      size,
      exp: expiresAt.getTime() / 1000,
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
