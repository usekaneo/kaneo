import { describe, expect, it } from "vite-plus/test";
import { selectOfficialPlugins } from "./select-official-plugins.js";

const plugins = [{ id: "gantt" }, { id: "calendar" }];

describe("selectOfficialPlugins", () => {
  it("loads every official plugin unless the config turns it off", () => {
    expect(selectOfficialPlugins(plugins, {})).toEqual(plugins);
    expect(selectOfficialPlugins(plugins, { gantt: true })).toEqual(plugins);
    expect(selectOfficialPlugins(plugins, { gantt: false })).toEqual([
      { id: "calendar" },
    ]);
  });
});
