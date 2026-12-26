import { Result } from "effect";
import { describe, expect, it } from "vite-plus/test";
import { resolveKaneoTarget } from "./kaneo-target.js";

describe("resolveKaneoTarget", () => {
  it("prefers --kaneo-version and normalizes it", () => {
    expect(
      resolveKaneoTarget({
        flag: " v2.38.0 ",
        installationVersion: "2.37.0",
        configPackageVersion: "2.36.0",
      }),
    ).toEqual(Result.succeed({ version: "2.38.0", source: "flag" }));
  });

  it("rejects a bad override even when an installation is available", () => {
    const result = resolveKaneoTarget({
      flag: "latest",
      installationVersion: "2.37.0",
      configPackageVersion: null,
    });
    expect(Result.isFailure(result)).toBe(true);
  });

  it("prefers the installation over the project's @kaneo/config", () => {
    expect(
      resolveKaneoTarget({
        flag: undefined,
        installationVersion: "2.37.0",
        configPackageVersion: "2.36.0",
      }),
    ).toEqual(Result.succeed({ version: "2.37.0", source: "installation" }));
  });
});
