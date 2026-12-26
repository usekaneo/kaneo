import { describe, expect, it } from "vite-plus/test";
import { makeUi } from "../render/ui.js";
import { stringWidth } from "../render/width.js";
import { renderProjectChange } from "./render-project-change.js";

const ui = makeUi({
  color: 0,
  unicode: true,
  hyperlinks: false,
  animate: false,
  columns: 80,
});

describe("renderProjectChange", () => {
  it("shows the move target", () => {
    expect(
      renderProjectChange(ui, {
        verb: "Moved",
        name: "Kaneo Web",
        key: "KAN",
        url: "https://kaneo.test/p",
        target: "Side Project",
      })[1],
    ).toBe("  ✓ Moved project Kaneo Web · KAN → Side Project");
  });

  it("shortens a long name to fit 80 columns", () => {
    const [, line] = renderProjectChange(ui, {
      verb: "Archived",
      name: "A very long project name ".repeat(5).trim(),
      key: "LONG",
      url: "https://kaneo.test/p",
    });
    expect(stringWidth(line ?? "")).toBeLessThanOrEqual(80);
    expect(line).toContain("… · LONG");
  });

  it("uses ASCII glyphs when the terminal needs them", () => {
    const ascii = makeUi({
      color: 0,
      unicode: false,
      hyperlinks: false,
      animate: false,
      columns: 80,
    });
    expect(
      renderProjectChange(ascii, {
        verb: "Deleted",
        name: "Kaneo Web",
        key: "KAN",
        url: "",
        detail: "12 tasks",
      })[1],
    ).toBe("  + Deleted project Kaneo Web - KAN - 12 tasks");
  });
});
