import { describe, expect, it } from "vite-plus/test";
import { plainCapabilities } from "../render/capabilities.js";
import { makeUi } from "../render/ui.js";
import { stringWidth } from "../render/width.js";
import { renderTaskMove } from "./render-task-move.js";

const ui = makeUi({ ...plainCapabilities, columns: 40 });

describe("renderTaskMove", () => {
  it("keeps both ticket ids visible when truncating a long title", () => {
    const [, line = ""] = renderTaskMove(ui, {
      fromLabel: "KAN-12",
      toLabel: "MOB-4",
      url: "https://kaneo.test/task/1",
      title: "A".repeat(60),
    });
    expect(line).toContain("KAN-12 → MOB-4");
    expect(stringWidth(line)).toBe(40);
    expect(line.endsWith("…")).toBe(true);
  });
});
