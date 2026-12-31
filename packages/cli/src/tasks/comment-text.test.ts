import { describe, expect, it } from "vite-plus/test";
import { normalizeComment } from "./comment-text.js";

describe("normalizeComment", () => {
  it("keeps indentation on the first line and inner blank lines", () => {
    expect(normalizeComment("\n  \n    code\n\nmore  \n")).toBe(
      "    code\n\nmore",
    );
  });

  it("returns an empty string for whitespace", () => {
    expect(normalizeComment(" \n\t\n ")).toBe("");
  });
});
