import { describe, expect, it } from "vite-plus/test";
import { normalizeApiServerUrl } from "../../../apps/api/src/utils/openapi-spec";

describe("normalizeApiServerUrl", () => {
  it("normalizes trailing slashes to a single /api suffix", () => {
    expect(normalizeApiServerUrl("https://cloud.kaneo.app///")).toBe(
      "https://cloud.kaneo.app/api",
    );
    expect(normalizeApiServerUrl("https://cloud.kaneo.app/api/")).toBe(
      "https://cloud.kaneo.app/api",
    );
  });
});
