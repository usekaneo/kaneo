import { describe, expect, it } from "vite-plus/test";
import { getAssignableRoleOptions } from "./get-assignable-role-options";

describe("getAssignableRoleOptions", () => {
  it("keeps a member's current role selectable when it is not listed", () => {
    expect(getAssignableRoleOptions(undefined, "Designer")).toEqual([
      "viewer",
      "member",
      "admin",
      "Designer",
    ]);
    expect(getAssignableRoleOptions(["viewer"], "viewer")).toEqual(["viewer"]);
  });

  it("never offers the owner role", () => {
    expect(getAssignableRoleOptions(["viewer"], "owner")).toEqual(["viewer"]);
  });
});
