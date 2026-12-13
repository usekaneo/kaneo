import { expect, it } from "vite-plus/test";
import { imageContentType } from "./image-content-type";

it.each([
  ["GIF89a", "image/gif"],
  ["GIF87a", "image/gif"],
  ["RIFF....WEBP", "image/webp"],
  ["....ftypavif", "image/avif"],
  ["....ftypheic", "image/heic"],
  ["....ftypmif1", "image/heif"],
  ["....ftypmp42", null],
  ["RIFFWEBP", null],
  ["\x89PNG", null],
  ["<svg>", null],
])("identifies %s without a filename", (header, expected) => {
  const bytes = Uint8Array.from(header, (char) => char.charCodeAt(0));
  expect(imageContentType(bytes.buffer)).toBe(expected);
});
it("rejects empty photos even if the picker supplied a MIME type", () => {
  expect(imageContentType(new ArrayBuffer(0), "image/png")).toBeNull();
});
