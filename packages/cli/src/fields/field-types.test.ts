import { Result } from "effect";
import { describe, expect, it } from "vite-plus/test";
import {
  checkFieldOptions,
  fieldOptions,
  parseFieldType,
} from "./field-types.js";

describe("parseFieldType", () => {
  it("rejects inherited properties as field types", () => {
    expect(Result.isFailure(parseFieldType("constructor"))).toBe(true);
  });
});

describe("checkFieldOptions", () => {
  it("trims and removes duplicate options", () => {
    const type = Result.getOrThrow(parseFieldType(" Select "));
    expect(checkFieldOptions(type, [" iOS ", "iOS", ""])).toEqual(
      Result.succeed(["iOS"]),
    );
  });

  it("needs one option for a dropdown and two for a multi-select", () => {
    expect(Result.isFailure(checkFieldOptions("dropdown", []))).toBe(true);
    const type = Result.getOrThrow(parseFieldType("multi-select"));
    expect(Result.isFailure(checkFieldOptions(type, ["iOS", "iOS"]))).toBe(
      true,
    );
  });

  it("refuses options for types without choices", () => {
    expect(checkFieldOptions("text", [])).toEqual(Result.succeed(undefined));
    const type = Result.getOrThrow(parseFieldType("Number"));
    expect(Result.isFailure(checkFieldOptions(type, ["1"]))).toBe(true);
  });
});

describe("fieldOptions", () => {
  it("reads arrays and JSON strings and ignores anything else", () => {
    expect(fieldOptions(["a", 1, "b"])).toEqual(["a", "b"]);
    expect(fieldOptions('["x","y"]')).toEqual(["x", "y"]);
    expect(fieldOptions("oops")).toEqual([]);
  });
});
