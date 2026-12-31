import { defineWeb } from "@kaneo/plugin-sdk/web";
import { expect, it } from "vite-plus/test";
import { loadedPluginsFixture } from "./loaded-plugins-fixture";
import { pluginsForWorkspace } from "./plugins-for-workspace";

const plugin = { id: "gantt", definition: defineWeb({}) };
const local = loadedPluginsFixture("ws-b", [plugin]);

it("excludes stale runtime plugins even when the record belongs to the route", () => {
  const stale = loadedPluginsFixture("ws-a", [plugin]);
  expect(pluginsForWorkspace([...stale, ...local], "ws-b", "ws-b")).toEqual(
    local,
  );
});

it("withholds plugins until the record owner matches the route", () => {
  expect(pluginsForWorkspace(local, "ws-b", undefined)).toEqual([]);
  expect(pluginsForWorkspace(local, "ws-b", "ws-a")).toEqual([]);
});
