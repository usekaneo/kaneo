import { describe, expect, it } from "vite-plus/test";
import { plainCapabilities } from "../render/capabilities.js";
import { makeUi } from "../render/ui.js";
import { stringWidth } from "../render/width.js";
import {
  renderRelationLinked,
  renderRelationsRemoved,
} from "./render-relation-change.js";

const ui = makeUi(plainCapabilities);

const task = { label: "KAN-3", url: "https://kaneo.test/3" };
const other = { label: "KAN-4", url: "https://kaneo.test/4" };

describe("renderRelationLinked", () => {
  it("truncates the other title to the terminal width", () => {
    const [, line = ""] = renderRelationLinked(ui, {
      type: "blocked-by",
      task,
      other: { ...other, title: "B".repeat(100) },
    });
    expect(line).toContain("KAN-3 is now blocked by KAN-4");
    expect(stringWidth(line)).toBe(80);
    expect(line.endsWith("…")).toBe(true);
  });
});

describe("renderRelationsRemoved", () => {
  it("counts several removed relations", () => {
    expect(
      renderRelationsRemoved(ui, {
        types: ["blocks", "relates-to"],
        task,
        other,
      })[1],
    ).toBe("  ✓ Removed 2 relations between KAN-3 and KAN-4");
  });

  it("falls back for unknown types", () => {
    expect(
      renderRelationsRemoved(ui, { types: ["duplicates"], task, other })[1],
    ).toBe("  ✓ Unlinked KAN-3 and KAN-4");
  });
});
