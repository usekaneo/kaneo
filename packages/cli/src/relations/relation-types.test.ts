import { Result } from "effect";
import { describe, expect, it } from "vite-plus/test";
import {
  parseRelationType,
  perspectiveOf,
  relationHeading,
  toApiRelation,
} from "./relation-types.js";

describe("parseRelationType", () => {
  it("accepts the friendly words in any case or spacing", () => {
    expect(Result.getOrThrow(parseRelationType("blocks"))).toBe("blocks");
    expect(Result.getOrThrow(parseRelationType("Blocked by"))).toBe(
      "blocked-by",
    );
    expect(Result.getOrThrow(parseRelationType("subtask_of"))).toBe(
      "subtask-of",
    );
    expect(Result.getOrThrow(parseRelationType("related"))).toBe("relates-to");
    expect(Result.getOrThrow(parseRelationType("child-of"))).toBe("subtask-of");
  });

  it("lists the valid types for an unknown word", () => {
    expect(Result.isFailure(parseRelationType("constructor"))).toBe(true);
    const result = parseRelationType("follows");
    expect(Result.isFailure(result)).toBe(true);
    if (Result.isFailure(result)) {
      expect(result.failure.message).toBe('"follows" is not a relation type.');
      expect(result.failure.hint).toBe(
        "Use one of: subtask-of, parent-of, blocks, blocked-by, relates-to.",
      );
    }
  });

  it("explains that duplicates is not supported", () => {
    const result = parseRelationType("duplicates");
    expect(Result.isFailure(result)).toBe(true);
    if (Result.isFailure(result)) {
      expect(result.failure.message).toBe(
        'Kaneo has no "duplicates" relation.',
      );
      expect(result.failure.hint).toContain("relates-to is the closest match");
    }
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
    expect(toApiRelation("blocked-by", "a", "b")).toEqual({
      sourceTaskId: "b",
      targetTaskId: "a",
      relationType: "blocks",
    });
  });

  it("maps relates-to to related", () => {
    expect(toApiRelation("relates-to", "a", "b").relationType).toBe("related");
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
