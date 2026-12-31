import { describe, expect, it } from "vite-plus/test";
import { checkWorkspaceName } from "../../../apps/api/src/utils/check-workspace-name";

describe("checkWorkspaceName", () => {
  it("rejects names with embedded URLs (2026-05-28 phishing pattern)", () => {
    const result = checkWorkspaceName(
      "BANK OPER https://ij5205.craftum.io/page2",
    );
    expect(result.ok).toBe(false);
  });

  it("accepts up to 100 characters", () => {
    const name = "My Team – Project".padEnd(100, "a");
    expect(checkWorkspaceName(name).ok).toBe(true);
    expect(checkWorkspaceName(name + "a").ok).toBe(false);
  });

  it("rejects names with HTML / template chars", () => {
    expect(checkWorkspaceName("<!DOCTYPE html><script>").ok).toBe(false);
    expect(checkWorkspaceName("hello {{name}}").ok).toBe(false);
  });

  it("rejects whitespace-only names", () => {
    expect(checkWorkspaceName("   ").ok).toBe(false);
  });
});
