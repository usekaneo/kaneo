import { sign, verify } from "hono/jwt";
import { z } from "zod";
import { resolveAuthSecret } from "../utils/auth-secret";
import type { Download } from "./storage-backend";

export const DOWNLOAD_TOKEN_HEADER = "X-Kaneo-Download-Token";

// AUTH_SECRET signs other tokens too. The purpose keeps them apart.
const downloadTokenSchema = z.object({
  purpose: z.literal("storage-download"),
  key: z.string(),
  filename: z.string(),
});

export function signDownloadToken(
  { key, filename }: Download,
  expiresAt: Date,
) {
  return sign(
    {
      purpose: "storage-download",
      key,
      filename,
      exp: expiresAt.getTime() / 1000,
    },
    resolveAuthSecret(),
    "HS256",
  );
}

export async function readDownloadToken(token: string): Promise<Download> {
  return downloadTokenSchema.parse(
    await verify(token, resolveAuthSecret(), "HS256"),
  );
}
