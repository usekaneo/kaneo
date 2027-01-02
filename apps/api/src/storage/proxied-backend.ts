import { Readable } from "node:stream";
import { normalizeApiServerUrl } from "../utils/openapi-spec";
import { resolveByteRange } from "./byte-range";
import type { ObjectStore, StorageBackend, Upload } from "./storage-backend";
import { signUploadToken, UPLOAD_TOKEN_HEADER } from "./upload-token";

export async function writeObject(
  store: ObjectStore,
  upload: Upload,
  body: Readable,
) {
  // A body that fails before the store reads it would otherwise crash the API.
  body.on("error", () => {});
  try {
    await store.write(upload, body);
  } finally {
    body.destroy();
  }
}

/** Sends uploads through the API instead of straight from client to storage. */
export function proxiedBackend(
  store: ObjectStore,
  uploadTtlSeconds: number,
): StorageBackend {
  return {
    head: store.head,
    remove: store.remove,
    probe: store.probe,
    async createUpload(upload) {
      const apiUrl = normalizeApiServerUrl(
        process.env.KANEO_API_URL || "http://localhost:1337",
      );
      return {
        uploadUrl: `${apiUrl}/storage/upload`,
        headers: {
          "Content-Type": upload.contentType,
          // Not in the URL, because proxies log those.
          [UPLOAD_TOKEN_HEADER]: await signUploadToken(
            upload,
            uploadTtlSeconds,
          ),
        },
      };
    },
    async read(key, range) {
      const { size = 0, contentType, lastModified } = await store.head(key);
      const part = range ? resolveByteRange(range, size) : undefined;
      return {
        body: Readable.toWeb(await store.open(key, part)),
        contentType,
        contentLength: part ? part.end - part.start + 1 : size,
        contentRange: part && `bytes ${part.start}-${part.end}/${size}`,
        etag: undefined,
        lastModified,
      };
    },
    async copy(sourceKey, key) {
      const { size = 0, contentType = "" } = await store.head(sourceKey);
      const source = await store.open(sourceKey);
      await writeObject(store, { key, size, contentType }, source);
    },
  };
}
