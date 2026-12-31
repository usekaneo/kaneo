import { describe, expect, it } from "vite-plus/test";
import {
  filterOptionWorkspaceIds,
  parseWorkspaceBoardScope,
} from "./workspace-board-scope";

describe("workspace board scope", () => {
  const memberships = [{ id: "b" }, { id: "a" }, { id: "c" }];

  it("keeps absent and unknown saved scopes in the open workspace", () => {
    expect(parseWorkspaceBoardScope(undefined)).toBe("workspace");
    const scope = parseWorkspaceBoardScope("nonsense");
    expect(filterOptionWorkspaceIds("a", scope, memberships)).toEqual(["a"]);
  });

  it("adds other workspaces only after memberships load in all scope", () => {
    const scope = parseWorkspaceBoardScope("all");
    expect(filterOptionWorkspaceIds("a", scope, undefined)).toEqual(["a"]);
    expect(filterOptionWorkspaceIds("a", scope, memberships)).toEqual([
      "a",
      "b",
      "c",
    ]);
  });
});
