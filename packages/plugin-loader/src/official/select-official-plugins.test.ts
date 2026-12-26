import { expect, it } from "vite-plus/test";
import { selectOfficialPlugins } from "./select-official-plugins.js";

it("keeps explicitly enabled and default plugins when a neighbor is disabled", () => {
  const plugins = [{ id: "gantt" }, { id: "calendar" }, { id: "list" }];
  expect(
    selectOfficialPlugins(plugins, { gantt: false, calendar: true }),
  ).toEqual([{ id: "calendar" }, { id: "list" }]);
});
