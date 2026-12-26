import { describe, expect, it } from "vite-plus/test";
import { catalogWarning } from "./catalog-warning.js";

describe("catalogWarning", () => {
  it("warns that unlisted packages run with full access", () => {
    expect(catalogWarning("kaneo-plugin-x", { status: "unlisted" })).toBe(
      "kaneo-plugin-x is not listed in the Kaneo plugin catalog. Plugins run with full access to Kaneo, so only add packages you trust.",
    );
  });
});
