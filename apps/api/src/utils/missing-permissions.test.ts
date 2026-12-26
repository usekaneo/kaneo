import { describe, expect, it } from "vite-plus/test";
import { missingPermissions } from "./missing-permissions";

describe("missingPermissions", () => {
  it("lists each required action the statements lack", () => {
    expect(
      missingPermissions(
        { task: ["read"] },
        { task: ["read", "update", "delete"], project: ["create"] },
      ),
    ).toEqual(["task:update", "task:delete", "project:create"]);
  });
});
