import { expect, it } from "vite-plus/test";
import { normalizeBaseUrl } from "./normalize-base-url.js";

it("removes trailing slashes and the API suffix while preserving the deployment path", () => {
  expect(normalizeBaseUrl("https://example.test/team/api/")).toBe(
    "https://example.test/team",
  );
});
