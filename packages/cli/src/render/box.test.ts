import { describe, expect, it } from "vite-plus/test";
import { box } from "./box.js";
import { plainCapabilities } from "./capabilities.js";
import { makeUi } from "./ui.js";
import { stringWidth } from "./width.js";

describe("box", () => {
  it("fits ASCII borders and overflowing content in a narrow terminal", () => {
    const ui = makeUi({ ...plainCapabilities, unicode: false, columns: 20 });
    const lines = box(ui, [
      "a very long line that does not fit in twenty columns",
    ]);
    expect(lines[0]?.startsWith("+-")).toBe(true);
    expect(lines[1]?.startsWith("|")).toBe(true);
    for (const line of lines) expect(stringWidth(line)).toBeLessThanOrEqual(20);
  });
});
