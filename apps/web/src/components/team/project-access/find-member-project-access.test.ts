import { describe, expect, it } from "vite-plus/test";
import { findMemberProjectAccess } from "./find-member-project-access";

describe("findMemberProjectAccess", () => {
  it("treats members missing from the restricted list as having every project", () => {
    expect(findMemberProjectAccess([], "user-1")).toEqual({
      projectAccess: "all",
      projectIds: [],
    });
    expect(findMemberProjectAccess(undefined, "user-1").projectAccess).toBe(
      "all",
    );
  });
});
