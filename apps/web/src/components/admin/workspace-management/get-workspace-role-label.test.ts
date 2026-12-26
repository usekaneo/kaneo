import { describe, expect, it } from "vite-plus/test";
import { getWorkspaceRoleLabel } from "./get-workspace-role-label";

const t = (key: string) => `t(${key})`;

describe("getWorkspaceRoleLabel", () => {
  it("preserves custom role names that match object properties", () => {
    expect(getWorkspaceRoleLabel("constructor", t)).toBe("constructor");
  });

  it("lists every role of a member with several", () => {
    expect(getWorkspaceRoleLabel("admin,Designer", t)).toBe(
      "t(team:roles.admin), Designer",
    );
  });
});
