import { Result } from "effect";
import { describe, expect, it } from "vite-plus/test";
import {
  parseRelationType,
  perspectiveOf,
  relationHeading,
  toApiRelation,
} from "./relation-types.js";

describe("parseRelationType", () => {
  it("rejects inherited properties as relation types", () => {
    expect(Result.isFailure(parseRelationType("constructor"))).toBe(true);
  });

  it("rejects unsupported duplicates", () => {
    expect(Result.isFailure(parseRelationType("duplicates"))).toBe(true);
  });
});

describe("toApiRelation", () => {
  it("makes the first task the source for parent-of", () => {
    expect(toApiRelation("parent-of", "parent", "child")).toEqual({
      sourceTaskId: "parent",
      targetTaskId: "child",
      relationType: "subtask",
    });
  });

  it("makes the blocker the source of a blocks relation", () => {
    expect(toApiRelation("blocks", "a", "b")).toEqual({
      sourceTaskId: "a",
      targetTaskId: "b",
      relationType: "blocks",
    });
    const inverse = Result.getOrThrow(parseRelationType("Blocked by"));
    expect(toApiRelation(inverse, "a", "b")).toEqual({
      sourceTaskId: "b",
      targetTaskId: "a",
      relationType: "blocks",
    });
  });

  it("maps aliases to API relations", () => {
    const related = Result.getOrThrow(parseRelationType("related"));
    expect(toApiRelation(related, "a", "b").relationType).toBe("related");
    expect(Result.getOrThrow(parseRelationType("child_of"))).toBe("subtask-of");
  });
});

describe("perspectiveOf", () => {
  it("preserves unknown API relation types", () => {
    const relation = { sourceTaskId: "a", relationType: "duplicates" };
    expect(perspectiveOf(relation, "a").type).toBe("duplicates");
  });
});

describe("labels", () => {
  it("treats inherited property names as unknown relation types", () => {
    expect(relationHeading("constructor")).toBe("Constructor");
  });
});
