import { expect, it } from "vite-plus/test";
import { plainCapabilities } from "../render/capabilities.js";
import { makeUi } from "../render/ui.js";
import { stringWidth } from "../render/width.js";
import type { PluginJson } from "./plugin-json.js";
import { renderPluginList } from "./render-plugin-list.js";

const plugins: ReadonlyArray<PluginJson> = [
  {
    id: "gantt",
    name: "Gantt",
    packageName: "@kaneo/gantt",
    version: "0.1.0",
    description: null,
    official: true,
    enabled: true,
  },
  {
    id: "kaneo-plugin-task-progress",
    name: "Task progress",
    packageName: "kaneo-plugin-task-progress",
    version: "0.2.0",
    description: null,
    official: false,
    enabled: false,
  },
];

it("keeps the Enabled column when optional columns no longer fit", () => {
  const ui = makeUi({ ...plainCapabilities, columns: 40 });
  const lines = renderPluginList(ui, plugins);
  expect(lines[1]).toMatch(/Name\s+ID\s+Enabled$/u);
  expect(lines[2]).toMatch(/gantt\s+✓ on$/u);
  expect(lines[3]).toMatch(/kaneo-.*…\s+off$/u);
  for (const line of lines) expect(stringWidth(line)).toBeLessThanOrEqual(40);
});
