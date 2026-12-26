import { describe, expect, it } from "vite-plus/test";
import type { PlankaCard, PlankaList } from "./client.js";
import {
  buildDescription,
  formatComment,
  planColumns,
  toDueDate,
} from "./mapping.js";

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

function card(partial: Partial<PlankaCard> & { id: string }): PlankaCard {
  return {
    boardId: "b1",
    listId: "l1",
    name: "Card",
    description: null,
    position: 0,
    dueDate: null,
    isDueCompleted: null,
    isClosed: null,
    commentsTotal: 0,
    ...partial,
  };
}

describe("planColumns", () => {
  it("orders by position and marks closed lists as final", () => {
    const planned = planColumns([
      list({ id: "b", name: "Done", type: "closed", position: 2 }),
      list({ id: "a", name: "To Do", position: 1 }),
    ]);

    expect(planned.map((column) => column.slug)).toEqual(["to-do", "done"]);
    expect(planned.map((column) => column.isFinal)).toEqual([false, true]);
  });

  it("renames lists whose slug is a reserved virtual status", () => {
    const [planned] = planColumns([list({ id: "a", name: "Planned" })]);

    expect(planned?.slug).toBe("planned-list");
    expect(planned?.renamedFrom).toBe("Planned");
  });

  it("disambiguates lists that would collide on slug", () => {
    const planned = planColumns([
      list({ id: "a", name: "In Review", position: 0 }),
      list({ id: "b", name: "in review", position: 1 }),
      list({ id: "c", name: "In  Review", position: 2 }),
    ]);

    expect(new Set(planned.map((column) => column.slug)).size).toBe(3);
    expect(planned[1]?.renamedFrom).toBe("in review");
  });

  it("falls back to a usable name when the list name has no alphanumerics", () => {
    const [planned] = planColumns([list({ id: "a", name: "???" })]);

    expect(planned?.slug).toBe("untitled");
  });

  it("handles a null list name", () => {
    const [planned] = planColumns([list({ id: "a", name: null })]);

    expect(planned?.slug).toBe("untitled");
  });
});

describe("buildDescription", () => {
  it("returns the description alone when there are no checklists", () => {
    const result = buildDescription(
      card({ id: "a", description: "Ship it" }),
      [],
      [],
    );

    expect(result).toBe("Ship it");
  });
});

describe("formatComment", () => {
  it("returns the text unchanged when there is no date", () => {
    const result = formatComment({
      id: "c1",
      cardId: "a",
      userId: null,
      text: "Orphaned",
      createdAt: null,
    });

    expect(result).toBe("Orphaned");
  });
});

describe("toDueDate", () => {
  it("keeps a bare day distinguishable from a timestamp for the standalone importer", () => {
    expect(toDueDate(card({ id: "a", dueDate: "2026-03-04" }))).toBe(
      "2026-03-04",
    );
  });

  it("normalizes a valid due date", () => {
    expect(
      toDueDate(card({ id: "a", dueDate: "2026-03-04T10:00:00.000Z" })),
    ).toBe("2026-03-04T10:00:00.000Z");
  });

  it("drops missing or unparseable dates", () => {
    expect(toDueDate(card({ id: "a", dueDate: null }))).toBeUndefined();
    expect(toDueDate(card({ id: "a", dueDate: "not-a-date" }))).toBeUndefined();
  });
});
