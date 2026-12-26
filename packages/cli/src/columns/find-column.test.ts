import { Result } from "effect";
import { describe, expect, it } from "vite-plus/test";
import { findColumn } from "./find-column.js";

const columns = [
  { id: "c1", slug: "to-do", name: "To Do" },
  { id: "c2", slug: "in-progress", name: "In Progress" },
  { id: "c3", slug: "done", name: "Done" },
];

describe("findColumn", () => {
  it("lists the slugs when nothing matches", () => {
    const result = findColumn(columns, "qa", "--before");
    expect(Result.isFailure(result)).toBe(true);
    if (Result.isFailure(result)) {
      expect(result.failure.message).toBe(
        '--before "qa" does not match a column in this project.',
      );
      expect(result.failure.hint).toBe("Columns: to-do, in-progress, done.");
    }
  });
});
