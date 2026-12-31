import { Result } from "effect";
import { describe, expect, it } from "vite-plus/test";
import { parsePackageName } from "./package-name.js";

describe("parsePackageName", () => {
  it("accepts a trimmed scoped package", () => {
    expect(parsePackageName(" @acme/kaneo-reports ")).toEqual(
      Result.succeed("@acme/kaneo-reports"),
    );
  });

  it("keeps the scope in the suggestion for a versioned package", () => {
    const result = parsePackageName("@acme/reports@latest");
    expect(Result.isFailure(result) && result.failure.message).toContain(
      "kaneo plugin add @acme/reports without a version",
    );
  });

  it("rejects malformed names and local paths", () => {
    expect(Result.isFailure(parsePackageName("Not Valid"))).toBe(true);
    expect(Result.isFailure(parsePackageName("../local"))).toBe(true);
  });
});
