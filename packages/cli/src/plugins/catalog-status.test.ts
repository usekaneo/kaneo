import { describe, expect, it } from "vite-plus/test";
import { catalogStatus } from "./catalog-status.js";

describe("catalogStatus", () => {
  it("treats a valid empty catalog as unlisted", () => {
    expect(catalogStatus({ plugins: [] }, "x")).toBe("unlisted");
  });

  it("returns null for anything that is not an index", () => {
    expect(catalogStatus(null, "x")).toBeNull();
    expect(catalogStatus([], "x")).toBeNull();
    expect(catalogStatus({ plugins: {} }, "x")).toBeNull();
  });
});
