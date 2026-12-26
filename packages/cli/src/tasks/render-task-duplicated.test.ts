import { describe, expect, it } from "vite-plus/test";
import { plainCapabilities } from "../render/capabilities.js";
import { makeUi } from "../render/ui.js";
import { stringWidth } from "../render/width.js";
import { renderTaskDuplicated } from "./render-task-duplicated.js";

const ui = makeUi(plainCapabilities);

describe("renderTaskDuplicated", () => {
  it("keeps the source and copy visible when shortening a long title", () => {
    const [, line] = renderTaskDuplicated(ui, {
      sourceLabel: "KAN-3",
      label: "MOB-120",
      url: "https://kaneo.test/t",
      title: "A very long task title ".repeat(6),
    });
    expect(line).toContain("KAN-3 → MOB-120");
    expect(line).toMatch(/…$/u);
    expect(stringWidth(line ?? "")).toBeLessThanOrEqual(80);
  });
});
