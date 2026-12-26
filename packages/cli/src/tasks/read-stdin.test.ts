import { Readable } from "node:stream";
import { describe, expect, it } from "vite-plus/test";
import { readStream } from "./read-stdin.js";

describe("readStream", () => {
  it("joins strings and decodes UTF-8 split across byte chunks", async () => {
    const bytes = new TextEncoder().encode("Café ✓");
    const chunks = [
      "Text: ",
      bytes.slice(0, 4),
      bytes.slice(4, 6),
      bytes.slice(6),
    ];
    expect(await readStream(Readable.from(chunks))).toBe("Text: Café ✓");
  });
});
