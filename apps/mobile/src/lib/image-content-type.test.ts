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
  ["<svg>", null],
])("identifies %s without a filename", (header, expected) => {
  const bytes = Uint8Array.from(header, (char) => char.charCodeAt(0));
  expect(imageContentType(bytes.buffer)).toBe(expected);
});

it("rejects a partial PNG signature", () => {
  const truncated = Uint8Array.of(0x89, 0x50, 0x4e, 0x47);
  expect(imageContentType(truncated.buffer)).toBeNull();
});

it("rejects empty photos even if the picker supplied a MIME type", () => {
  expect(imageContentType(new ArrayBuffer(0), "image/png")).toBeNull();
});

function fileTypeBox(payload: string, size = 8 + payload.length) {
  const bytes = Uint8Array.from("....ftyp" + payload, (char) =>
    char.charCodeAt(0),
  );
  new DataView(bytes.buffer).setUint32(0, size);
  return bytes.buffer;
}

it.each([
  ["mif1", "avif", "image/avif"],
  ["msf1", "avis", "image/avif"],
  ["isom", "avif", "image/avif"],
  ["mif1", "heic", "image/heic"],
  ["mif1", "heix", "image/heic"],
  ["msf1", "hevc", "image/heic"],
  ["msf1", "hevx", "image/heic"],
  ["isom", "mif1", "image/heif"],
  ["isom", "msf1", "image/heif"],
])(
  "checks compatible brands after %s for %s",
  (major, compatible, expected) => {
    const body = fileTypeBox(major + "\0\0\0\0iso8" + compatible);
    expect(imageContentType(body)).toBe(expected);
  },
);

it("skips the minor version and ignores brands beyond the declared or actual size", () => {
  expect(imageContentType(fileTypeBox("isomavif"))).toBeNull();
  expect(imageContentType(fileTypeBox("isom....avif", 16))).toBeNull();
  expect(imageContentType(fileTypeBox("mif1....avif", 19))).toBe("image/heif");
  expect(imageContentType(fileTypeBox("isom....avi", 20))).toBeNull();
  expect(imageContentType(fileTypeBox("avif....", 8))).toBeNull();
});

it("reads compatible brands to EOF for a zero-size box", () => {
  expect(imageContentType(fileTypeBox("isom....mif1avif", 0))).toBe(
    "image/avif",
  );
});

it("respects the extended size and handles a truncated size field", () => {
  const extended = fileTypeBox("........mif1....heic", 1);
  const view = new DataView(extended);
  view.setUint32(8, 0);
  view.setUint32(12, extended.byteLength);
  expect(imageContentType(extended)).toBe("image/heic");
  view.setUint32(12, extended.byteLength - 4);
  expect(imageContentType(extended)).toBe("image/heif");
  expect(imageContentType(fileTypeBox("avif", 1))).toBeNull();
});

it.each([0, 0xffffffff])(
  "limits brand detection for declared size %i",
  (size) => {
    const padding = ".".repeat(64 * 1024);
    expect(
      imageContentType(fileTypeBox("isom...." + padding + "avif", size)),
    ).toBeNull();
    expect(
      imageContentType(fileTypeBox("mif1...." + padding + "heic", size)),
    ).toBe("image/heif");
    expect(
      imageContentType(fileTypeBox("mif1....iso8avif" + padding, size)),
    ).toBe("image/avif");
  },
);
