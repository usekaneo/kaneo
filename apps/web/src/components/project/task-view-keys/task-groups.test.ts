import { describe, expect, it } from "vite-plus/test";
import { moveTarget, stepFocus } from "./task-groups";

const groups = [
  { id: "todo", taskIds: ["a", "b", "c"] },
  { id: "doing", taskIds: [] },
  { id: "review", taskIds: ["d"] },
  { id: "done", taskIds: ["e", "f"], collapsed: true },
];

describe("stepFocus in a list", () => {
  it("walks visible tasks across groups and stops at the ends", () => {
    expect(stepFocus(groups, "list", "c", "down")).toBe("d");
    expect(stepFocus(groups, "list", "d", "down")).toBe("d");
    expect(stepFocus(groups, "list", "a", "up")).toBe("a");
    expect(stepFocus(groups, "list", "d", "up")).toBe("c");
  });

  it("starts at the first or last task without focus", () => {
    expect(stepFocus(groups, "list", null, "down")).toBe("a");
    expect(stepFocus(groups, "list", null, "up")).toBe("d");
    expect(stepFocus(groups, "list", "e", "down")).toBe("a");
  });
});

describe("stepFocus on a board", () => {
  it("stops at the first and last task in a column", () => {
    expect(stepFocus(groups, "board", "c", "down")).toBe("c");
    expect(stepFocus(groups, "board", "a", "up")).toBe("a");
    expect(stepFocus(groups, "board", "missing", "down")).toBe("a");
  });

  it("jumps to the nearest row of the next column with tasks", () => {
    expect(stepFocus(groups, "board", "c", "right")).toBe("d");
    expect(stepFocus(groups, "board", "d", "left")).toBe("a");
    expect(stepFocus(groups, "board", "d", "right")).toBe("d");
  });
});

describe("moveTarget", () => {
  it("targets the neighbouring task within a group", () => {
    expect(moveTarget(groups, "list", "c", "up")).toBe("b");
    expect(moveTarget(groups, "list", "c", "top")).toBe("a");
  });

  it("does nothing at the edge of a group", () => {
    expect(moveTarget(groups, "list", "a", "top")).toBeNull();
    expect(moveTarget(groups, "list", "c", "down")).toBeNull();
  });

  it("can move into an empty column but not past the board edge", () => {
    expect(moveTarget(groups, "board", "d", "left")).toBe("doing");
    expect(moveTarget(groups, "board", "a", "left")).toBeNull();
  });
});
