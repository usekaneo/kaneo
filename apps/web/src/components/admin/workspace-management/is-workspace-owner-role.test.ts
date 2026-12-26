import { describe, expect, it } from "vite-plus/test";
import { isWorkspaceOwnerRole } from "./is-workspace-owner-role";

describe("isWorkspaceOwnerRole", () => {
  it.each([
    ["member,owner", true],
    ["admin", false],
    ["owners", false],
  ])("treats %j as owner: %s", (role, expected) => {
    expect(isWorkspaceOwnerRole(role)).toBe(expected);
  });
});
