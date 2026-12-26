import { describe, expect, it } from "vite-plus/test";
import { fieldOptions } from "./field-options";

describe("fieldOptions", () => {
  it("preserves the string options in order across stored representations", () => {
    const options = ["Low", 1, null, "High"];
    const encoded = JSON.stringify(options);
    for (const value of [options, encoded, JSON.stringify(encoded)])
      expect(fieldOptions(value)).toEqual(["Low", "High"]);
  });

  it("returns no options for absent, malformed or non-array values", () => {
    for (const value of [undefined, null, "", "[", "{}", "true", 1])
      expect(fieldOptions(value)).toEqual([]);
  });
});
