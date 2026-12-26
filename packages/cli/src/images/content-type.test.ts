import { describe, expect, it } from "vite-plus/test";
import { contentTypeFor, isInlineImageType } from "./content-type.js";
import { pngBytes, solid } from "./image-fixtures.js";

const text = new TextEncoder().encode("hello");

describe("contentTypeFor", () => {
  it("trusts the bytes over the extension for images", () => {
    const type = contentTypeFor(
      "shot.jpg",
      pngBytes(1, 1, solid(1, 1, [0, 0, 0, 255])),
    );
    expect(type).toBe("image/png");
    expect(isInlineImageType(type)).toBe(true);
  });

  it("falls back to the extension", () => {
    const pdf = contentTypeFor("notes.PDF", text);
    const svg = contentTypeFor("logo.svg", text);
    expect(pdf).toBe("application/pdf");
    expect(svg).toBe("image/svg+xml");
    expect(isInlineImageType(pdf)).toBe(false);
    expect(isInlineImageType(svg)).toBe(false);
    expect(contentTypeFor("archive.tar.gz", text)).toBe("application/gzip");
    expect(contentTypeFor("README", text)).toBe("application/octet-stream");
    expect(contentTypeFor("file.constructor", text)).toBe(
      "application/octet-stream",
    );
  });
});
