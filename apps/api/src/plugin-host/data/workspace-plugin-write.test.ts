import { describe, expect, it } from "vite-plus/test";
import { toWorkspacePluginWrite } from "./workspace-plugin-write";

const official = { official: true };

describe("toWorkspacePluginWrite", () => {
  it("updates both fields when a request supplies both", () => {
    expect(
      toWorkspacePluginWrite(official, {
        enabled: false,
        settings: { label: "Roadmap" },
      }).update,
    ).toEqual({ enabled: false, settings: { label: "Roadmap" } });
  });

  it("updates nothing when a request supplies neither field", () => {
    expect(toWorkspacePluginWrite(official, {})).toEqual({
      insert: { enabled: true, settings: {} },
      update: {},
    });
  });
});
