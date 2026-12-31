import { Directory, Paths } from "expo-file-system";
import { isAvailableAsync, shareAsync } from "expo-sharing";

const CACHE_NAME = "kaneo-attachments";
const HANDOFF_MS = 10 * 60 * 1000;
const BINARY = "application/octet-stream";

// Android's filename lookup can miss documents with spaces or non-ASCII names.
const documentTypes = new Map([
  ["pdf", "application/pdf"],
  ["txt", "text/plain"],
  ["md", "text/markdown"],
  ["csv", "text/csv"],
  ["doc", "application/msword"],
  [
    "docx",
    "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  ],
  ["xls", "application/vnd.ms-excel"],
  ["xlsx", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"],
  ["ppt", "application/vnd.ms-powerpoint"],
  [
    "pptx",
    "application/vnd.openxmlformats-officedocument.presentationml.presentation",
  ],
]);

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

    const type = response.headers
      .get("content-type")
      ?.split(";")[0]
      .trim()
      .toLowerCase();
    const extension =
      filename.match(/\.([a-z0-9]+)$/i)?.[1].toLowerCase() ?? "";
    const mimeType =
      type && type !== BINARY
        ? type
        : (documentTypes.get(extension) ?? (file.type || BINARY));
    const canShare = await isAvailableAsync();
    if (!current()) return;
    if (canShare) {
      await shareAsync(file.uri, { mimeType });
    } else {
      await file.preview({ mimeType });
    }
    shared = true;
  } finally {
    // Android recipients may still be reading the file after the chooser closes.
    if (shared) setTimeout(() => remove(directory), HANDOFF_MS);
    else remove(directory);
  }
}
