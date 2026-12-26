import { describe, expect, it } from "vite-plus/test";
import { plainCapabilities } from "../render/capabilities.js";
import { makeUi } from "../render/ui.js";
import { stringWidth } from "../render/width.js";
import type { FieldJson } from "./field-json.js";
import { renderFieldList } from "./render-field-list.js";
import { renderTaskFields } from "./render-task-fields.js";

const ui = makeUi(plainCapabilities);

const points: FieldJson = {
  id: "f_points",
  name: "Story points",
  type: "number",
  required: false,
  defaultValue: null,
  options: [],
};

const platform: FieldJson = {
  id: "f_platform",
  name: "Platform",
  type: "multiselect",
  required: true,
  defaultValue: null,
  options: ["iOS", "Android", "Web", "x".repeat(80)],
};

describe("renderFieldList", () => {
  it("shows name, type, options and required in 80 columns", () => {
    const lines = renderFieldList(ui, {
      projectName: "Kaneo Web",
      fields: [points, platform],
    });
    expect(lines[1]).toMatch(/Story points\s+Number$/u);
    expect(lines[2]).toMatch(
      /Platform\s+Multi-select\s+iOS, Android, Web, .*…\s+required$/u,
    );
    for (const line of lines) expect(stringWidth(line)).toBeLessThanOrEqual(80);
  });
});

describe("renderTaskFields", () => {
  it("distinguishes false from an unset field below a truncated title", () => {
    const lines = renderTaskFields(ui, {
      label: "KAN-12",
      title: "T".repeat(120),
      url: "http://localhost:5173/task",
      fields: [
        { ...platform, value: null },
        { id: "f_flag", name: "Blocked", type: "boolean", value: false },
        { id: "f_ready", name: "Ready", type: "boolean", value: true },
      ],
    });
    expect(lines[1]).toContain("…");
    expect(lines.slice(3, -1)).toEqual([
      "    Platform  not set",
      "    Blocked   No",
      "    Ready     Yes",
    ]);
    for (const line of lines) expect(stringWidth(line)).toBeLessThanOrEqual(80);
  });
});
