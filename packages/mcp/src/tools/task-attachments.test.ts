import { describe, expect, it } from "vite-plus/test";
import {
  decodeBase64Payload,
  formatAttachmentMarkdown,
  isImageContentType,
} from "./task-attachments.js";

describe("task attachments", () => {
  it("decodes standard base64 while ignoring whitespace", () => {
    const bytes = decodeBase64Payload("aGVs\nbG8=");
    expect(bytes.toString()).toBe("hello");
  });

  it("rejects malformed base64 that contains decodable data", () => {
    const validPrefix = Buffer.from("hello").toString("base64");
    expect(() => decodeBase64Payload(`${validPrefix}***`)).toThrow(
      "not valid base64",
    );
  });

  it("escapes markdown delimiters in filenames", () => {
    const url = "https://kaneo.example/api/asset/1";
    expect(
      formatAttachmentMarkdown(
        "x](https://attacker.example/track) ![x",
        "image/png",
        url,
      ),
    ).toBe(
      "![x\\](https://attacker.example/track) !\\[x](https://kaneo.example/api/asset/1)",
    );
  });

  it("uses image markdown only for supported image types", () => {
    const url = "https://kaneo.example/api/asset/1";
    expect(formatAttachmentMarkdown("report.pdf", "application/pdf", url)).toBe(
      "[report.pdf](https://kaneo.example/api/asset/1)",
    );
    expect(formatAttachmentMarkdown("shot.PNG", "IMAGE/PNG", url)).toBe(
      "![shot.PNG](https://kaneo.example/api/asset/1)",
    );
  });

  it("ignores content type parameters and casing for image detection", () => {
    const url = "https://kaneo.example/api/asset/1";
    expect(isImageContentType("image/png; charset=utf-8")).toBe(true);
    expect(isImageContentType("IMAGE/JPEG ; q=0.9")).toBe(true);
    expect(isImageContentType("application/pdf; charset=utf-8")).toBe(false);
    expect(
      formatAttachmentMarkdown("shot.png", "image/png; charset=utf-8", url),
    ).toBe("![shot.png](https://kaneo.example/api/asset/1)");
  });
});
