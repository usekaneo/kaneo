import { describe, expect, it } from "vite-plus/test";
import { matchColumn } from "./match-column.js";

const columns = [
  { id: "c1", slug: "to-do", name: "To Do" },
  { id: "c2", slug: "in-progress", name: "In Progress" },
  { id: "c3", slug: "in-review", name: "In Review" },
  { id: "c4", slug: "done", name: "Done" },
];

const slugOf = (reference: string) => matchColumn(columns, reference)?.slug;

describe("matchColumn", () => {
  it("matches normalized column references", () => {
    expect(slugOf(" IN-PROGRESS ")).toBe("in-progress");
    expect(slugOf("to_do")).toBe("to-do");
  });

  it("prefers a real column over an alias", () => {
    const custom = [...columns, { id: "c5", slug: "doing", name: "Doing" }];
    expect(matchColumn(custom, "doing")?.id).toBe("c5");
  });

  it("rejects aliases that map to more than one column", () => {
    const custom = [
      { slug: "in-progress", name: "In Progress" },
      { slug: "wip", name: "In progress" },
    ];
    expect(matchColumn(custom, "doing")).toBeUndefined();
  });

  it("rejects loose matches that hit more than one column", () => {
    const custom = [
      { slug: "todo", name: "Later" },
      { slug: "to-do-now", name: "To Do" },
    ];
    expect(matchColumn(custom, "to do")?.slug).toBe("to-do-now");
    expect(matchColumn(custom, "to_do")).toBeUndefined();
  });

  it("returns nothing for unknown or empty input", () => {
    expect(slugOf("constructor")).toBeUndefined();
    expect(slugOf("  ")).toBeUndefined();
  });
});
