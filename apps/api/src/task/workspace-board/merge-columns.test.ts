import { describe, expect, it } from "vite-plus/test";
import { mergeColumns } from "./merge-columns";

const column = (
  slug: string,
  name: string,
  position: number,
  extra: { icon?: string | null; isFinal?: boolean } = {},
) => ({
  slug,
  name,
  position,
  icon: extra.icon ?? null,
  isFinal: extra.isFinal ?? false,
});

describe("mergeColumns", () => {
  it("uses the majority name, first icon and any final flag", () => {
    const lanes = mergeColumns([
      column("to-do", "Backlog", 0),
      column("to-do", "To Do", 0, { icon: "check" }),
      column("to-do", "To Do", 0, { icon: "star", isFinal: true }),
    ]);

    expect(lanes).toEqual([
      { slug: "to-do", name: "To Do", icon: "check", isFinal: true },
    ]);
  });

  it("keeps the first name when names are tied", () => {
    const lanes = mergeColumns([
      column("to-do", "Backlog", 0),
      column("to-do", "To Do", 0),
    ]);

    expect(lanes[0]?.name).toBe("Backlog");
  });

  it("orders lanes by their earliest position, then by slug", () => {
    const lanes = mergeColumns([
      column("review", "Review", 3),
      column("testing", "Testing", 1),
      column("blocked", "Blocked", 2),
      column("review", "Review", 1),
      column("to-do", "To Do", 0),
    ]);

    expect(lanes.map((lane) => lane.slug)).toEqual([
      "to-do",
      "review",
      "testing",
      "blocked",
    ]);
  });

  it("appends one open lane per status without a column", () => {
    const lanes = mergeColumns(
      [column("to-do", "To Do", 0)],
      ["to-do", "legacy", "legacy"],
    );

    expect(lanes).toEqual([
      { slug: "to-do", name: "To Do", icon: null, isFinal: false },
      { slug: "legacy", name: "legacy", icon: null, isFinal: false },
    ]);
  });
});
