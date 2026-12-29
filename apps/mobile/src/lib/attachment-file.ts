import { Directory, Paths } from "expo-file-system";
import { isAvailableAsync, shareAsync } from "expo-sharing";

const CACHE_NAME = "kaneo-attachments";
const HANDOFF_MS = 10 * 60 * 1000;

function remove(directory: Directory) {
  try {
    if (directory.exists) directory.delete();
  } catch {
    // The OS can evict a cache entry between the check and deletion.
  }
}

export function clearAttachmentCache() {
  remove(new Directory(Paths.cache, CACHE_NAME));
}

export async function deliverAttachment(
  response: Response,
  filename: string,
  current: () => boolean,
) {
  const directory = new Directory(
    Paths.cache,
    CACHE_NAME,
    `${Date.now()}-${Math.random().toString(36).slice(2)}`,
  );
  directory.create({ intermediates: true });
  let shared = false;
  try {
    const file = directory.createFile(filename, null);
    await response.body!.pipeTo(file.writableStream());
    if (!current()) return;
    const length = response.headers.get("content-length");
    if (
      !file.size ||
      (length &&
        !response.headers.has("content-encoding") &&
        Number(length) !== file.size)
    ) {
      throw new Error("Incomplete attachment");
    }

    // Kaneo serves documents as generic binary. Let the OS identify them by name.
    const type = response.headers
      .get("content-type")
      ?.split(";")[0]
      .trim()
      .toLowerCase();
    const mimeType =
      type && type !== "application/octet-stream"
        ? type
        : file.type || undefined;
    if (await isAvailableAsync()) {
      if (!current()) return;
      await shareAsync(file.uri, { mimeType });
    } else {
      if (!current()) return;
      await file.preview({ mimeType });
    }
    shared = true;
  } finally {
    // Android recipients may still be reading the file after the chooser closes.
    if (shared) setTimeout(() => remove(directory), HANDOFF_MS);
    else remove(directory);
  }
}
