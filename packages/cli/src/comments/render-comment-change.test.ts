import { describe, expect, it } from "vite-plus/test";
import { plainCapabilities } from "../render/capabilities.js";
import { makeUi } from "../render/ui.js";
import { stringWidth } from "../render/width.js";
import { renderCommentChange } from "./render-comment-change.js";

const ui = makeUi({ ...plainCapabilities, columns: 50 });
const url = "https://kaneo.test/task/1";

describe("renderCommentChange", () => {
  it("leaves out the preview for empty content", () => {
    expect(
      renderCommentChange(ui, {
        verb: "Deleted",
        label: "KAN-3",
        url,
        content: "",
      })[1],
    ).toBe("  ✓ Deleted a comment on KAN-3");
  });

  it("fits the preview to the terminal width", () => {
    const [, line = ""] = renderCommentChange(ui, {
      verb: "Edited",
      label: "KAN-3",
      url,
      content: "**Ship** " + "word ".repeat(40),
    });
    expect(line).toContain("KAN-3 · Ship ");
    expect(stringWidth(line)).toBeLessThanOrEqual(50);
    expect(line.endsWith("…")).toBe(true);
  });
});
