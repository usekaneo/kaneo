import { HTTPException } from "hono/http-exception";
import {
  InvalidUploadedAssetError,
  verifyTaskAssetUpload,
} from "../../storage/s3";

export async function verifyUploadedAttachment(
  key: string,
  expected: { size: number; contentType: string },
) {
  try {
    return await verifyTaskAssetUpload(key, expected);
  } catch (error) {
    const invalid = error instanceof InvalidUploadedAssetError;
    throw new HTTPException(invalid ? 400 : 503, {
      message: invalid ? error.message : "Unable to verify uploaded object.",
    });
  }
}
