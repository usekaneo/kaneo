import { describe, expect, it } from "vite-plus/test";
import { describeError } from "./describe.js";
import * as Errors from "./errors.js";
import { isBuildError } from "./is-build-error.js";
import { toBuildError } from "./to-build-error.js";

const samples = [
  new Errors.PackageJsonMissing({ root: "/work/plugin" }),
  new Errors.PackageJsonInvalid({ message: "package.json is not an object" }),
  new Errors.EntryMissing(),
  new Errors.ViteMissing(),
  new Errors.ViteUnloadable({ detail: "boom" }),
  new Errors.ViteTooOld({ version: "6.3.0" }),
  new Errors.TypesFailed({ message: "TypeScript could not generate" }),
  new Errors.InvalidOutput({ problems: ["a", "b"] }),
  new Errors.BuildFailed({ message: "Unexpected token" }),
];

describe("describeError", () => {
  it("has a message for every error and recognizes it as a build error", () => {
    for (const error of samples) {
      expect(isBuildError(error)).toBe(true);
      expect(describeError(error).message.length).toBeGreaterThan(0);
    }
  });

  it("reports all invalid build outputs", () => {
    const error = new Errors.InvalidOutput({ problems: ["bad CSS", "bad JS"] });
    const { message } = describeError(error);
    expect(message).toContain("bad CSS");
    expect(message).toContain("bad JS");
  });
});

describe("toBuildError", () => {
  it("keeps build errors and wraps anything else", () => {
    const missing = new Errors.EntryMissing();
    expect(toBuildError(missing)).toBe(missing);
    const wrapped = toBuildError("Unexpected token");
    expect(wrapped._tag).toBe("BuildFailed");
    expect(describeError(wrapped).message).toBe("Unexpected token");
    expect(isBuildError({ _tag: "Other" })).toBe(false);
  });
});
