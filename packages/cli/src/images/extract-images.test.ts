import { describe, expect, it } from "vite-plus/test";
import { extractImages } from "./extract-images.js";

describe("extractImages", () => {
  it("finds Markdown images with titles and escaped alt text", () => {
    expect(
      extractImages(
        'Intro ![Login \\[old\\] page](/api/asset/a1 "Before") and ![](https://cdn.test/b.png)',
      ),
    ).toEqual([
      { url: "/api/asset/a1", alt: "Login [old] page" },
      { url: "https://cdn.test/b.png", alt: "" },
    ]);
  });

  it("reads angle bracket destinations and balanced parentheses", () => {
    expect(
      extractImages(
        "![a](<https://cdn.test/my shot.png>) ![b](https://cdn.test/x_(1).png)",
      ),
    ).toEqual([
      { url: "https://cdn.test/my shot.png", alt: "a" },
      { url: "https://cdn.test/x_(1).png", alt: "b" },
    ]);
  });

  it("reads unquoted URLs and ignores attribute names inside quoted text", () => {
    expect(
      extractImages(
        '<img alt="example src=other" src=/api/asset/1> <img src=https://cdn.test/logo.png>',
      ),
    ).toEqual([
      { url: "/api/asset/1", alt: "example src=other" },
      { url: "https://cdn.test/logo.png", alt: "" },
    ]);
  });

  it("finds resized images written as img tags", () => {
    expect(
      extractImages(
        '<img src="/api/asset/a1" alt="Tom &amp; Jerry" width="320" />\n<img alt=\'x\' src=\'https://cdn.test/c.png\'>',
      ),
    ).toEqual([
      { url: "/api/asset/a1", alt: "Tom & Jerry" },
      { url: "https://cdn.test/c.png", alt: "x" },
    ]);
  });

  it("keeps document order across syntaxes and skips non-image attachments", () => {
    expect(
      extractImages(
        [
          '<img src="/api/asset/1">',
          "![two](/api/asset/2)",
          '<kaneo-attachment url="/api/asset/p1" filename="spec.pdf" mime-type="application/pdf" />',
          '<kaneo-attachment url="http://localhost:1337/api/asset/i1" filename="diagram.png" mime-type="image/png" size="20" />',
          '<kaneo-attachment url="http://localhost:1337/api/asset/i2" filename="photo.JPG" />',
        ].join("\n"),
      ),
    ).toEqual([
      { url: "/api/asset/1", alt: "" },
      { url: "/api/asset/2", alt: "two" },
      { url: "http://localhost:1337/api/asset/i1", alt: "diagram.png" },
      { url: "http://localhost:1337/api/asset/i2", alt: "photo.JPG" },
    ]);
  });

  it("ignores code, comments, duplicates and unusable links", () => {
    const markdown = [
      "```md",
      "![in a fence](/api/asset/fenced)",
      "```",
      "Inline `![code](/api/asset/code)` stays text.",
      "<!-- ![hidden](/api/asset/hidden) -->",
      "Just [a link](https://kaneo.app).",
      "![dup](/api/asset/1) ![dup again](/api/asset/1)",
      "![data](data:image/png;base64,AAAA) ![js](javascript:alert(1))",
    ].join("\n");
    expect(extractImages(markdown)).toEqual([
      { url: "/api/asset/1", alt: "dup" },
    ]);
  });
});
