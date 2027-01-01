import { HTTPException } from "hono/http-exception";
import { validateTaskAssetUploadInput } from "../../storage/s3";

export function assertUploadAllowed(contentType: string, size: number) {
  try {
    validateTaskAssetUploadInput(contentType, size);
  } catch (error) {
    throw new HTTPException(400, {
      message:
        error instanceof Error ? error.message : "Invalid image upload request",
    });
  }
}
