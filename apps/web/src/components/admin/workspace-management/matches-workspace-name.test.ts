import { describe, expect, it } from "vite-plus/test";
import { matchesWorkspaceName } from "./matches-workspace-name";

describe("matchesWorkspaceName", () => {
  it("ignores surrounding spaces in the typed name", () => {
    expect(matchesWorkspaceName("  Acme ", "Acme")).toBe(true);
  });

  it("rejects partial names and a blank workspace name", () => {
    expect(matchesWorkspaceName("Acm", "Acme")).toBe(false);
    expect(matchesWorkspaceName("", "  ")).toBe(false);
  });
});
