import { describe, expect, it } from "vite-plus/test";
import { absoluteImageUrl, resolveImageUrl, sendsToken } from "./image-url.js";

const api = "https://kaneo.example.com";

describe("resolveImageUrl", () => {
  it("preserves an API server subpath when resolving assets", () => {
    expect(absoluteImageUrl("/api/asset/x", "https://example.com/kaneo")).toBe(
      "https://example.com/kaneo/api/asset/x",
    );
  });

  it("rejects links that are not http", () => {
    expect(resolveImageUrl("javascript:alert(1)", api)).toBeNull();
    expect(resolveImageUrl("  ", api)).toBeNull();
  });
});

describe("sendsToken", () => {
  const url = (value: string) => new URL(value);

  it("never sends it to other hosts, ports or schemes", () => {
    expect(sendsToken(url("https://evil.test/api/asset/abc"), api)).toBe(false);
    expect(
      sendsToken(url("https://kaneo.example.com:8443/api/asset/abc"), api),
    ).toBe(false);
    expect(sendsToken(url("http://kaneo.example.com/api/asset/abc"), api)).toBe(
      false,
    );
    expect(
      sendsToken(url("https://kaneo.example.com.evil.test/api/asset/a"), api),
    ).toBe(false);
  });

  it("keeps it off other API routes, including public avatars", () => {
    expect(sendsToken(url(`${api}/api/user/avatar/a1`), api)).toBe(false);
    expect(sendsToken(url(`${api}/api/task/export/p1`), api)).toBe(false);
  });
});
