import { describe, expect, it } from "vite-plus/test";
import {
  decodeBase64Payload,
  formatAttachmentMarkdown,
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
});
