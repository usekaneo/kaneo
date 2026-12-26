import { describe, expect, it } from "vite-plus/test";
import { renderCell } from "../render/cell.js";
import { makeUi } from "../render/ui.js";
import { barSegments } from "./progress-bar.js";

const unicode = makeUi({
  color: 0,
  unicode: true,
  hyperlinks: false,
  animate: false,
  columns: 80,
});
const ascii = makeUi({
  color: 0,
  unicode: false,
  hyperlinks: false,
  animate: false,
  columns: 80,
});
const bar = (ratio: number) =>
  renderCell(barSegments(unicode, ratio, 10), unicode);

describe("barSegments", () => {
  it("fills in proportion to the ratio", () => {
    expect(bar(0)).toBe("▱▱▱▱▱▱▱▱▱▱");
    expect(bar(0.5)).toBe("▰▰▰▰▰▱▱▱▱▱");
    expect(bar(1)).toBe("▰▰▰▰▰▰▰▰▰▰");
  });

  it("shows any progress at all and keeps a gap until it is complete", () => {
    expect(bar(0.01)).toBe("▰▱▱▱▱▱▱▱▱▱");
    expect(bar(0.99)).toBe("▰▰▰▰▰▰▰▰▰▱");
  });

  it("falls back to ASCII", () => {
    expect(renderCell(barSegments(ascii, 0.3, 10), ascii)).toBe("###-------");
  });
});
