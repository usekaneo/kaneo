import { describe, expect, it } from "vite-plus/test";
import {
  checkWorkspaceRoleName,
  MAX_WORKSPACE_ROLE_NAME_LENGTH,
} from "../../../apps/api/src/utils/check-workspace-role-name";

describe("checkWorkspaceRoleName", () => {
  it("limits the stored lowercase name to 64 characters", () => {
    const name = "QA Lead-tier_2".padEnd(MAX_WORKSPACE_ROLE_NAME_LENGTH, "a");
    expect(checkWorkspaceRoleName(name).ok).toBe(true);
    expect(checkWorkspaceRoleName(name + "a").ok).toBe(false);
    expect(checkWorkspaceRoleName("İ".repeat(33)).ok).toBe(false);
  });

  it("rejects comma-separated role injection", () => {
    expect(checkWorkspaceRoleName("QA,admin").ok).toBe(false);
  });

  it("rejects empty names", () => {
    expect(checkWorkspaceRoleName("").ok).toBe(false);
  });

  it.each([" qa", "qa "])("rejects the padded role name %o", (name) => {
    expect(checkWorkspaceRoleName(name).ok).toBe(false);
  });

  it("rejects control characters", () => {
    expect(checkWorkspaceRoleName("qa\nlead").ok).toBe(false);
    expect(checkWorkspaceRoleName("qa\u007flead").ok).toBe(false);
  });
});
