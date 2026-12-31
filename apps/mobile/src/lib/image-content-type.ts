// Match the inline formats served by the asset route. The system picker may
// return neither a filename nor a MIME type for a native photo.
export function imageContentType(
  body: ArrayBuffer,
  pickerType?: string | null,
  fileType?: string,
): string | null {
  if (!body.byteLength) return null;
  for (const type of [pickerType, fileType]) {
    const mime = type?.trim().toLowerCase();
    if (mime && /^image\/(apng|avif|gif|heic|heif|jpe?g|png|webp)$/.test(mime))
      return mime;
  }

  const bytes = new Uint8Array(body);
  if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff)
    return "image/jpeg";
  const header = String.fromCharCode(...bytes.subarray(0, 12));
  if (header.startsWith("\x89PNG\r\n\x1a\n")) return "image/png";
  if (header.startsWith("GIF87a") || header.startsWith("GIF89a"))
    return "image/gif";
  if (
    header.startsWith("RIFF") &&
    header.endsWith("WEBP") &&
    header.length === 12
  )
    return "image/webp";
  return header.slice(4, 8) === "ftyp" ? fileTypeBoxMime(bytes) : null;
}

// A damaged box can claim the entire photo. Only inspect the first 4 KiB.
const MAX_FILE_TYPE_BYTES = 4096;

function fileTypeBoxMime(bytes: Uint8Array) {
  const view = new DataView(bytes.buffer);
  let size = view.getUint32(0);
  let major = 8;
  // A zero-size box extends to EOF. Size 1 introduces a 64-bit box size.
  if (size === 0) size = bytes.length;
  else if (size === 1) {
    if (bytes.length < 16) return null;
    size = view.getUint32(8) * 2 ** 32 + view.getUint32(12);
    major = 16;
  }

  const end = Math.min(size, bytes.length, MAX_FILE_TYPE_BYTES);
  let fallback = null;
  for (let offset = major; offset + 4 <= end; offset += 4) {
    if (offset === major + 4) continue; // Skip the minor version.
    const brand = String.fromCharCode(...bytes.subarray(offset, offset + 4));
    if (brand === "avif" || brand === "avis") return "image/avif";
    if (["heic", "heix", "hevc", "hevx"].includes(brand)) return "image/heic";
    if (brand === "mif1" || brand === "msf1") fallback = "image/heif";
  }
  return fallback;
}
