import { describe, expect, it } from "vite-plus/test";
import { boundBoardDescription } from "./bound-board-description";

describe("boundBoardDescription", () => {
  it("leaves patches without a description alone", () => {
    const patch = { title: "New title" };

    expect(boundBoardDescription(patch)).toBe(patch);
    expect(boundBoardDescription(undefined)).toBeUndefined();
  });

  it("keeps a description that fits on the board", () => {
    expect(boundBoardDescription({ description: "Short" })).toEqual({
      description: "Short",
      descriptionDeferred: false,
    });
  });
});
