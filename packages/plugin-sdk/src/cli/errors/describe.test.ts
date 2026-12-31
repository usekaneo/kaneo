import { expect, it } from "vite-plus/test";
import { describeError } from "./describe.js";
import * as Errors from "./errors.js";
import { toBuildError } from "./to-build-error.js";

it("preserves typed build failures that carry their own diagnostics", () => {
  for (const error of [
    new Errors.PackageJsonInvalid({ message: "Invalid manifest" }),
    new Errors.EntryMissing(),
    new Errors.ViteMissing(),
    new Errors.ViteUnloadable({ detail: "boom" }),
    new Errors.ViteTooOld({ version: "6.3.0" }),
    new Errors.TypesFailed({ message: "Type generation failed" }),
  ]) {
    expect(toBuildError(error)).toBe(error);
  }
});

it("wraps a foreign failure without losing its message", () => {
  const failure = Object.assign(new Error("Unexpected token"), {
    _tag: "Other",
  });
  const wrapped = toBuildError(failure);
  expect(toBuildError(wrapped)).toBe(wrapped);
  expect(wrapped._tag).toBe("BuildFailed");
  expect(describeError(wrapped).message).toBe("Unexpected token");
});
