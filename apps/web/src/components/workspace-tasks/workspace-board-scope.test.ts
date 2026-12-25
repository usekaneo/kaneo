import { describe, expect, it } from "vite-plus/test";
import {
  filterOptionWorkspaceIds,
  parseWorkspaceBoardScope,
} from "./workspace-board-scope";

describe("parseWorkspaceBoardScope", () => {
  it("defaults to the open workspace", () => {
    expect(parseWorkspaceBoardScope(undefined)).toBe("workspace");
    expect(parseWorkspaceBoardScope("nonsense")).toBe("workspace");
    expect(parseWorkspaceBoardScope("all")).toBe("all");
  });
});

describe("filterOptionWorkspaceIds", () => {
  const memberships = [{ id: "b" }, { id: "a" }, { id: "c" }];

  it("covers only the current workspace in workspace scope", () => {
    expect(filterOptionWorkspaceIds("a", "workspace", memberships)).toEqual([
      "a",
    ]);
  });

  it("puts the current workspace first in all scope", () => {
    expect(filterOptionWorkspaceIds("a", "all", memberships)).toEqual([
      "a",
      "b",
      "c",
    ]);
  });

  it("falls back to the current workspace while memberships load", () => {
    expect(filterOptionWorkspaceIds("a", "all", undefined)).toEqual(["a"]);
  });
});
