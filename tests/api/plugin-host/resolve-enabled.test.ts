import { describe, expect, it } from "vite-plus/test";
import {
  enabledInAnyWorkspace,
  enabledPluginIds,
  enabledWorkspaceIds,
} from "../../../apps/api/src/plugin-host/enablement/resolve-enabled";

const official = { id: "gantt", official: true };
const thirdParty = { id: "progress", official: false };

describe("enabledPluginIds", () => {
  it("resolves every loaded plugin against the workspace rows", () => {
    const other = { id: "reports", official: false };
    expect(
      enabledPluginIds(
        [official, thirdParty, other],
        [
          { pluginId: "progress", enabled: true },
          { pluginId: "reports", enabled: false },
          { pluginId: "uninstalled", enabled: true },
        ],
      ),
    ).toEqual(new Set(["gantt", "progress"]));

    expect(
      enabledPluginIds(
        [official, thirdParty],
        [{ pluginId: "gantt", enabled: false }],
      ),
    ).toEqual(new Set());
  });
});

describe("enabledInAnyWorkspace", () => {
  it("includes each plugin once when it is on in any of the workspaces", () => {
    const other = { id: "reports", official: false };
    expect(
      enabledInAnyWorkspace(
        [official, thirdParty, other],
        [
          [{ pluginId: "progress", enabled: true }],
          [
            { pluginId: "progress", enabled: true },
            { pluginId: "gantt", enabled: false },
          ],
        ],
      ),
    ).toEqual(new Set(["gantt", "progress"]));

    expect(
      enabledInAnyWorkspace(
        [official, thirdParty],
        [
          [{ pluginId: "gantt", enabled: false }],
          [{ pluginId: "gantt", enabled: false }],
        ],
      ),
    ).toEqual(new Set());
  });
});

describe("enabledWorkspaceIds", () => {
  const workspaces = [
    { workspaceId: "w1", enabled: null },
    { workspaceId: "w2", enabled: true },
    { workspaceId: "w3", enabled: false },
  ];

  it("includes workspaces without a row for official plugins", () => {
    expect(enabledWorkspaceIds(official, workspaces)).toEqual(["w1", "w2"]);
  });

  it("includes only workspaces that turned a third-party plugin on", () => {
    expect(enabledWorkspaceIds(thirdParty, workspaces)).toEqual(["w2"]);
  });
});
