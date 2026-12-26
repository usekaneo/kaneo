import { describe, expect, it } from "vite-plus/test";
import { besidePicture } from "./side-by-side.js";

describe("besidePicture", () => {
  it("pads the picture column when the text is taller", () => {
    expect(
      besidePicture({ lines: ["AA"], columns: 2 }, ["one", "", "three"], {
        indent: 0,
        gap: 2,
      }),
    ).toEqual(["AA  one", "  ", "    three"]);
  });
});
