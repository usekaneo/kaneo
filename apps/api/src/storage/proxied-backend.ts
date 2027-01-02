import { Readable } from "node:stream";
import { normalizeApiServerUrl } from "../utils/openapi-spec";
import { resolveByteRange } from "./byte-range";
import { DOWNLOAD_TOKEN_HEADER, signDownloadToken } from "./download-token";
import { signingWindow } from "./signing-window";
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

/** Sends files through the API instead of straight between client and storage. */
export function proxiedBackend(
  store: ObjectStore,
  ttlSeconds: number,
): StorageBackend {
  const apiUrl = () =>
    normalizeApiServerUrl(process.env.KANEO_API_URL || "http://localhost:1337");

  return {
    head: store.head,
    remove: store.remove,
    probe: store.probe,
    async createUpload(upload) {
      const { expiresAt } = signingWindow(ttlSeconds);
      return {
        uploadUrl: `${apiUrl()}/storage/upload`,
        headers: {
          "Content-Type": upload.contentType,
          // Not in the URL, because proxies log those.
          [UPLOAD_TOKEN_HEADER]: await signUploadToken(upload, expiresAt),
        },
        expiresAt: expiresAt.toISOString(),
      };
    },
    async createDownload(download) {
      const { expiresAt } = signingWindow(ttlSeconds);
      return {
        url: `${apiUrl()}/storage/download`,
        headers: {
          [DOWNLOAD_TOKEN_HEADER]: await signDownloadToken(download, expiresAt),
        },
        expiresAt: expiresAt.toISOString(),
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
