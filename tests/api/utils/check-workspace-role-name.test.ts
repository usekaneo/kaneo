import { describe, expect, it } from "vite-plus/test";
import {
  checkWorkspaceRoleName,
  MAX_WORKSPACE_ROLE_NAME_LENGTH,
} from "../../../apps/api/src/utils/check-workspace-role-name";

describe("checkWorkspaceRoleName", () => {
  it("accepts valid custom role names", () => {
    expect(checkWorkspaceRoleName("reviewer").ok).toBe(true);
    expect(checkWorkspaceRoleName("qa-lead").ok).toBe(true);
    expect(checkWorkspaceRoleName("QA Lead").ok).toBe(true);
    expect(checkWorkspaceRoleName("tier_2").ok).toBe(true);
    expect(
      checkWorkspaceRoleName("a".repeat(MAX_WORKSPACE_ROLE_NAME_LENGTH)).ok,
    ).toBe(true);
  });

  it("rejects names containing commas", () => {
    const result = checkWorkspaceRoleName("QA, Lead");
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.reason).toContain("commas");
    }
    expect(checkWorkspaceRoleName(",admin").ok).toBe(false);
  });

  it("rejects names longer than MAX_WORKSPACE_ROLE_NAME_LENGTH", () => {
    const result = checkWorkspaceRoleName(
      "a".repeat(MAX_WORKSPACE_ROLE_NAME_LENGTH + 1),
    );
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.reason).toContain(String(MAX_WORKSPACE_ROLE_NAME_LENGTH));
    }
  });

  it("checks the length of the lowercased role name that will be stored", () => {
    expect(checkWorkspaceRoleName("İ".repeat(33)).ok).toBe(false);
  });

  it("rejects empty or whitespace-only names", () => {
    expect(checkWorkspaceRoleName("").ok).toBe(false);
    expect(checkWorkspaceRoleName("   ").ok).toBe(false);
  });

  it.each([" qa", "qa ", " ".repeat(64) + "qa"])(
    "rejects a padded role name",
    (name) => {
      expect(checkWorkspaceRoleName(name).ok).toBe(false);
    },
  );

  it("rejects control characters", () => {
    expect(checkWorkspaceRoleName("qa\nlead").ok).toBe(false);
    expect(checkWorkspaceRoleName("qa\tlead").ok).toBe(false);
  });
});
