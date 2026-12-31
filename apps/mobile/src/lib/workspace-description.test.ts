import { describe, expect, it } from "vite-plus/test";

import {
  getWorkspaceDescription,
  workspaceDescriptionUpdate,
} from "./workspace-description";

describe("workspace descriptions", () => {
  it("prefers the first-class description over legacy metadata", () => {
    expect(
      getWorkspaceDescription({
        description: "Current description",
        metadata: { description: "Old description" },
      }),
    ).toBe("Current description");
  });

  it("reads old object and JSON descriptions when the column is missing or blank", () => {
    expect(
      getWorkspaceDescription({ metadata: { description: "Legacy" } }),
    ).toBe("Legacy");
    expect(
      getWorkspaceDescription({
        description: "  ",
        metadata: '{"description":"Legacy"}',
      }),
    ).toBe("Legacy");
  });

  it.each([null, "invalid JSON", "[]", 42])(
    "handles missing or malformed metadata: %j",
    (metadata) => {
      expect(getWorkspaceDescription({ metadata })).toBe("");
      expect(workspaceDescriptionUpdate("New description", metadata)).toEqual({
        description: "New description",
      });
    },
  );

  it("saves and clears a migrated description without reviving the legacy value", () => {
    const metadata = { description: "Old", custom: { enabled: true } };
    const saved = workspaceDescriptionUpdate("New", metadata);
    expect(saved).toEqual({
      description: "New",
      metadata: { ...metadata, description: "New" },
    });

    const cleared = workspaceDescriptionUpdate(
      "",
      JSON.stringify(saved.metadata),
    );
    expect(cleared).toEqual({
      description: "",
      metadata: { ...metadata, description: "" },
    });
    expect(getWorkspaceDescription(cleared)).toBe("");
  });

  it("ignores a non-string legacy description", () => {
    expect(getWorkspaceDescription({ metadata: { description: 42 } })).toBe("");
  });

  it("does not rewrite metadata that has no legacy description", () => {
    expect(
      workspaceDescriptionUpdate("New description", { custom: "kept" }),
    ).toEqual({ description: "New description" });
  });
});
