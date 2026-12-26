import { describe, expect, it } from "vite-plus/test";
import type { PlankaList } from "./client.js";
import { planColumns } from "./mapping.js";

function list(partial: Partial<PlankaList> & { id: string }): PlankaList {
  return {
    boardId: "b1",
    name: "List",
    type: "active",
    position: 0,
    color: null,
    ...partial,
  };
}

describe("planColumns", () => {
  it("renames lists whose slug is a reserved virtual status", () => {
    const [planned] = planColumns([list({ id: "a", name: "Planned" })]);

    expect(planned?.slug).toBe("planned-list");
    expect(planned?.renamedFrom).toBe("Planned");
  });

  it("disambiguates lists that would collide on slug", () => {
    const planned = planColumns([
      list({ id: "b", name: "in review", position: 1 }),
      list({ id: "a", name: "In Review", position: 0 }),
      list({ id: "c", name: "In  Review", position: 2 }),
    ]);

    expect(planned.map((column) => column.slug)).toEqual([
      "in-review",
      "in-review-2",
      "in-review-3",
    ]);
    expect(planned[1]?.renamedFrom).toBe("in review");
  });

  it("keeps lists with unusable names distinct", () => {
    const planned = planColumns([
      list({ id: "a", name: "???" }),
      list({ id: "b", name: null }),
    ]);
    expect(planned.map((column) => column.slug)).toEqual([
      "untitled",
      "untitled-2",
    ]);
  });
});
