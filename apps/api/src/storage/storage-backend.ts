import type { Readable } from "node:stream";

export type Upload = { key: string; contentType: string; size: number };

export type Download = { key: string; filename: string };

export type ObjectInfo = {
  size: number | undefined;
  contentType: string | undefined;
  lastModified?: Date;
};

export type AssetObject = {
  body: unknown;
  contentType: string | undefined;
  contentLength: number | undefined;
  contentRange: string | undefined;
  etag: string | undefined;
  lastModified: Date | undefined;
};

/** What Kaneo needs from file storage. Errors carry an HTTP status or errno. */
export type StorageBackend = {
  createUpload(upload: Upload): Promise<{
    uploadUrl: string;
    headers: Record<string, string>;
    expiresAt: string;
  }>;
  /** Anyone holding the URL and headers can read the file until it expires. */
  createDownload(download: Download): Promise<{
    url: string;
    headers: Record<string, string>;
    expiresAt: string;
  }>;
  head(key: string, abortSignal?: AbortSignal): Promise<ObjectInfo>;
  read(key: string, range?: string): Promise<AssetObject>;
  copy(sourceKey: string, destinationKey: string): Promise<void>;
  remove(key: string, abortSignal?: AbortSignal): Promise<void>;
  probe(abortSignal: AbortSignal): Promise<void>;
};

/**
 * A store that only the API can reach. `proxiedBackend` turns it into a
 * StorageBackend, so a new provider needs nothing beyond these operations.
 */
export type ObjectStore = Pick<StorageBackend, "head" | "remove" | "probe"> & {
  /** Must refuse to replace an existing object. */
  write(upload: Upload, body: Readable): Promise<void>;
  /** `end` is inclusive. */
  open(key: string, range?: { start: number; end: number }): Promise<Readable>;
};
