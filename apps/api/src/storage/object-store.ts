import { azureStore } from "./azure-store";
import { localStore } from "./local-store";
import type { ObjectStore } from "./storage-backend";

/** The store uploads pass through Kaneo for, or undefined when using S3. */
export function getObjectStore(): ObjectStore | undefined {
  const directory = process.env.LOCAL_STORAGE_PATH?.trim();
  const containerUrl = process.env.AZURE_STORAGE_CONTAINER_URL?.trim();
  if (directory && containerUrl) {
    throw new Error(
      "Set either LOCAL_STORAGE_PATH or AZURE_STORAGE_CONTAINER_URL, not both.",
    );
  }
  if (directory) return localStore(directory);
  if (containerUrl) return azureStore(containerUrl);
}
