import { describe, expect, it } from "vite-plus/test";
import { plainCapabilities } from "../../render/capabilities.js";
import { makeUi } from "../../render/ui.js";
import { stringWidth } from "../../render/width.js";
import { renderWorkspaceList } from "./render-workspace-list.js";
import type { WorkspaceJson } from "./workspace-json.js";

const ui = makeUi(plainCapabilities);

const acme: WorkspaceJson = {
  id: "tXNwjPJWwrkrDurpqDXi6O4q5FhiqVvC",
  name: "Acme Studio",
  slug: "acme-studio",
  role: "owner",
  description: null,
  active: true,
};

const side: WorkspaceJson = {
  id: "kqV6iY1NsUHx7GOWYfUo48SPnju4BGTU",
  name: "Side Project",
  slug: "side-project",
  role: null,
  description: null,
  active: false,
};

describe("renderWorkspaceList", () => {
  it("marks the active workspace and fits 80 columns", () => {
    const lines = renderWorkspaceList(ui, [acme, side]);
    expect(lines[1]).toContain("●");
    expect(lines[1]).toContain("Owner");
    expect(lines[1]).toContain(acme.id);
    expect(lines[2]).not.toContain("●");
    expect(lines[2]).toContain(side.id);
    for (const line of lines) expect(stringWidth(line)).toBeLessThanOrEqual(80);
  });
});
