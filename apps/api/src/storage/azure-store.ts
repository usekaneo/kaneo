import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";
import type { ContainerClient } from "@azure/storage-blob";
import type { ObjectStore } from "./storage-backend";

const BLOCK_BYTES = 4 * 1024 * 1024;

let cached: { url: string; container: Promise<ContainerClient> } | undefined;

// Loaded on first use, so other installations do not pay for the Azure SDK.
async function connect(url: string) {
  const [{ ContainerClient }, { DefaultAzureCredential }] = await Promise.all([
    import("@azure/storage-blob"),
    import("@azure/identity"),
  ]);
  return new ContainerClient(url, new DefaultAzureCredential());
}

function connectOnce(url: string) {
  if (cached?.url !== url) cached = { url, container: connect(url) };
  return cached.container;
}

export function azureStore(
  containerUrl: string,
  container = () => connectOnce(containerUrl),
): ObjectStore {
  const blob = async (key: string) =>
    (await container()).getBlockBlobClient(key);

  return {
    async write({ key, contentType }, body) {
      const client = await blob(key);
      // The SDK alone would wait forever for a body that has already failed.
      await pipeline(body, (chunks) =>
        client.uploadStream(Readable.from(chunks), BLOCK_BYTES, 1, {
          blobHTTPHeaders: { blobContentType: contentType },
          conditions: { ifNoneMatch: "*" },
        }),
      );
    },
    async head(key, abortSignal) {
      const client = await blob(key);
      const info = await client.getProperties({ abortSignal });
      return {
        size: info.contentLength,
        contentType: info.contentType,
        lastModified: info.lastModified,
      };
    },
    async open(key, range) {
      const client = await blob(key);
      const count = range && range.end - range.start + 1;
      const response = await client.download(range?.start, count);
      return response.readableStreamBody as Readable;
    },
    async remove(key, abortSignal) {
      const client = await blob(key);
      await client.deleteIfExists({ abortSignal, deleteSnapshots: "include" });
    },
    async probe(abortSignal) {
      await (await container()).getProperties({ abortSignal });
    },
  };
}
