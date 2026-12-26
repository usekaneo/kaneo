import { describe, expect, it } from "vite-plus/test";
import { plainCapabilities } from "../render/capabilities.js";
import { makeUi } from "../render/ui.js";
import { stringWidth } from "../render/width.js";
import { renderWorkspaceChange } from "./render-workspace-change.js";

const ui = makeUi(plainCapabilities);

describe("renderWorkspaceChange", () => {
  it("truncates a long name to 80 columns", () => {
    const lines = renderWorkspaceChange(ui, {
      verb: "Deleted",
      workspace: {
        id: "ws_acme",
        name: "A".repeat(120),
        slug: "acme-studio",
        description: null,
      },
    });
    expect(lines[1]?.endsWith("… · acme-studio")).toBe(true);
    for (const line of lines) expect(stringWidth(line)).toBeLessThanOrEqual(80);
  });
});
