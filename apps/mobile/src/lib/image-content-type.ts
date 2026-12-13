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
  if (header.slice(4, 8) === "ftyp") {
    const brand = header.slice(8);
    if (brand === "avif" || brand === "avis") return "image/avif";
    if (["heic", "heix", "hevc", "hevx"].includes(brand)) return "image/heic";
    if (brand === "mif1" || brand === "msf1") return "image/heif";
  }
  return null;
}
