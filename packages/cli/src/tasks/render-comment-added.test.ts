import { describe, expect, it } from "vite-plus/test";
import { plainCapabilities } from "../render/capabilities.js";
import { makeUi } from "../render/ui.js";
import { stringWidth } from "../render/width.js";
import { renderCommentAdded } from "./render-comment-added.js";

const ui = (columns: number) => makeUi({ ...plainCapabilities, columns });
const url = "https://kaneo.test/task/1";

describe("renderCommentAdded", () => {
  it("marks comments with more lines", () => {
    expect(
      renderCommentAdded(ui(80), {
        label: "KAN-12",
        url,
        content: "Looks good\n\nShip it",
      })[1],
    ).toContain("KAN-12 · Looks good …");
  });

  it("fits a long first line to the terminal width", () => {
    const [, line = ""] = renderCommentAdded(ui(40), {
      label: "KAN-12",
      url,
      content: "word ".repeat(30),
    });
    expect(stringWidth(line)).toBeLessThanOrEqual(40);
    expect(line.endsWith("…")).toBe(true);
  });
});
