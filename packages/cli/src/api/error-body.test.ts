import { describe, expect, it } from "vite-plus/test";
import { parseErrorBody, parseRetryAfter } from "./error-body.js";

describe("parseErrorBody", () => {
  it("reads OAuth style errors", () => {
    expect(parseErrorBody('{"error":"invalid_token"}', 401).message).toBe(
      "invalid_token",
    );
  });
});

describe("parseRetryAfter", () => {
  it("reads HTTP dates and ignores unusable headers", () => {
    expect(parseRetryAfter(new Date(30_000).toUTCString(), 0)).toBe(30);
    expect(parseRetryAfter(undefined, 0)).toBeNull();
    expect(parseRetryAfter("soon", 0)).toBeNull();
  });
});
