import { expect, it } from "vite-plus/test";
import { resolveApiBaseUrl } from "./api-url";

it("defaults to the local API when no host is configured", () => {
  expect(resolveApiBaseUrl(undefined)).toBe("http://localhost:1337/api");
});

it("keeps a configured deployment path with exactly one API suffix", () => {
  expect(resolveApiBaseUrl("https://example.test/team/")).toBe(
    "https://example.test/team/api",
  );
  expect(resolveApiBaseUrl("https://example.test/team/api/")).toBe(
    "https://example.test/team/api",
  );
});
