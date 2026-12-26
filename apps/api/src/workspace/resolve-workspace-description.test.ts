import { describe, expect, it } from "vite-plus/test";
import { resolveWorkspaceDescription } from "./resolve-workspace-description";

describe("resolveWorkspaceDescription", () => {
  it("falls back to metadata.description when the column is blank", () => {
    expect(
      resolveWorkspaceDescription({
        description: "   ",
        metadata: JSON.stringify({ description: "From metadata" }),
      }),
    ).toBe("From metadata");
  });

  it("ignores a blank metadata description", () => {
    expect(
      resolveWorkspaceDescription({
        description: null,
        metadata: JSON.stringify({ description: " \n " }),
      }),
    ).toBeNull();
  });

  it.each([
    ["a JSON null", "null"],
    ["a nested description", JSON.stringify({ description: { text: "x" } })],
  ])("tolerates metadata that is %s", (_label, metadata) => {
    expect(
      resolveWorkspaceDescription({ description: null, metadata }),
    ).toBeNull();
  });
});
