import { describe, expect, it } from "vite-plus/test";
import { plainCapabilities } from "../render/capabilities.js";
import { makeUi } from "../render/ui.js";
import { stringWidth } from "../render/width.js";
import { bulkHeadline, renderBulkResult } from "./render-bulk-result.js";

const tasks = [
  { label: "KAN-1", title: "Fix login redirect", url: "https://kaneo.test/1" },
  {
    label: "KAN-12",
    title: "A title long enough to need shortening on a narrow terminal",
    url: "https://kaneo.test/12",
  },
];

describe("bulkHeadline", () => {
  it("reports when a label removal affected no tasks", () => {
    expect(
      bulkHeadline({ kind: "removeLabel", labelName: "Bug" }, 2, 0).text,
    ).toContain("No change");
  });
});

describe("renderBulkResult", () => {
  it("reports skipped tasks and fits long titles on a narrow terminal", () => {
    const ui = makeUi({ ...plainCapabilities, columns: 44 });
    const lines = renderBulkResult(ui, {
      change: { kind: "addLabel", labelName: "Bug" },
      updated: 1,
      tasks,
    });
    expect(lines[1]).toContain("1 task (1 already had it)");
    expect(lines[4]).toMatch(/KAN-12.+…$/);
    for (const line of lines) expect(stringWidth(line)).toBeLessThanOrEqual(44);
  });
});
