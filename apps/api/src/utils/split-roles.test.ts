import { describe, expect, it } from "vite-plus/test";
import { splitRoles } from "./split-roles";

describe("splitRoles", () => {
  it("trims names and drops empty and repeated entries", () => {
    expect(splitRoles(" member , ,viewer,member,")).toEqual([
      "member",
      "viewer",
    ]);
  });

  it("never grants ownership by trimming a stored token", () => {
    for (const role of ["owner ", "member,\towner\n"]) {
      expect(splitRoles(role)).not.toContain("owner");
    }
    expect(splitRoles("member, owner,owner")).toEqual(["member", "owner"]);
  });

  it("returns an empty list for a missing role", () => {
    expect(splitRoles(null)).toEqual([]);
  });
});
