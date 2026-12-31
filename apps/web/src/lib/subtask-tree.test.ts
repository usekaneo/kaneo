import { describe, expect, it } from "vite-plus/test";
import {
  buildSubtaskChildren,
  flattenSubtaskRows,
  type TaskRelationEdge,
} from "./subtask-tree";

type T = { id: string };

const task = (id: string): T => ({ id });

const subtask = (source: string, target: string): TaskRelationEdge => ({
  sourceTaskId: source,
  targetTaskId: target,
  relationType: "subtask",
});

function flatten(
  tasks: T[],
  relations: TaskRelationEdge[],
  isExpanded: (rowId: string) => boolean = () => true,
) {
  return flattenSubtaskRows({
    tasks,
    children: buildSubtaskChildren(relations),
    tasksById: new Map(tasks.map((entry) => [entry.id, entry])),
    isExpanded,
  });
}

describe("buildSubtaskChildren", () => {
  it("keeps only distinct subtask edges", () => {
    const children = buildSubtaskChildren([
      subtask("a", "b"),
      subtask("a", "b"),
      subtask("a", "a"),
      { sourceTaskId: "a", targetTaskId: "c", relationType: "blocks" },
    ]);

    expect(children.get("a")).toEqual(["b"]);
  });
});

describe("flattenSubtaskRows", () => {
  it("stops at ancestors on a three-task cycle", () => {
    const tasks = [task("a"), task("b"), task("c")];
    const rows = flatten(tasks, [
      subtask("a", "b"),
      subtask("b", "c"),
      subtask("c", "a"),
    ]);

    expect(rows.map((row) => row.rowId)).toEqual([
      "a",
      "a/b",
      "a/b/c",
      "b",
      "b/c",
      "b/c/a",
      "c",
      "c/a",
      "c/a/b",
    ]);
  });

  it("renders a task under each of its parents", () => {
    const tasks = [task("p1"), task("p2"), task("shared")];
    const rows = flatten(tasks, [
      subtask("p1", "shared"),
      subtask("p2", "shared"),
    ]);

    expect(rows.map((row) => [row.rowId, row.depth])).toEqual([
      ["p1", 0],
      ["p1/shared", 1],
      ["p2", 0],
      ["p2/shared", 1],
      ["shared", 0],
    ]);
  });

  it("caps nesting on a layered graph with shared descendants", () => {
    // Every task on a level parents every task on the next. Expanding each
    // occurrence would enumerate simple paths: this shape produced 16,356 rows
    // before expansion was bounded, with no cycle anywhere in it.
    const LEVELS = 12;
    const WIDTH = 2;
    const tasks: T[] = [];
    const relations: TaskRelationEdge[] = [];

    for (let level = 0; level < LEVELS; level += 1) {
      for (let index = 0; index < WIDTH; index += 1) {
        tasks.push(task(`l${level}n${index}`));
      }
    }
    for (let level = 0; level < LEVELS - 1; level += 1) {
      for (let from = 0; from < WIDTH; from += 1) {
        for (let to = 0; to < WIDTH; to += 1) {
          relations.push(subtask(`l${level}n${from}`, `l${level + 1}n${to}`));
        }
      }
    }

    const rows = flattenSubtaskRows({
      tasks,
      children: buildSubtaskChildren(relations),
      tasksById: new Map(tasks.map((entry) => [entry.id, entry])),
      isExpanded: () => true,
      maxNestedRows: 200,
    });

    expect(rows.filter((row) => row.depth > 0)).toHaveLength(200);
    expect(rows.filter((row) => row.depth === 0)).toHaveLength(tasks.length);
  });

  it("caps a single parent with more children than the budget", () => {
    const parent = task("parent");
    const children = Array.from({ length: 50 }, (_, index) =>
      task(`child-${index}`),
    );
    const relations = children.map((child) => subtask("parent", child.id));

    const rows = flattenSubtaskRows({
      tasks: [parent],
      children: buildSubtaskChildren(relations),
      tasksById: new Map(
        [parent, ...children].map((entry) => [entry.id, entry]),
      ),
      isExpanded: () => true,
      maxNestedRows: 10,
    });

    // The budget used to be checked once per parent, so a wide parent emitted
    // every child regardless of it.
    expect(rows.filter((row) => row.depth > 0)).toHaveLength(10);
  });

  it("reports no children once the budget is spent", () => {
    const tasks = [task("a"), task("b")];
    const rows = flattenSubtaskRows({
      tasks,
      children: buildSubtaskChildren([subtask("a", "b"), subtask("b", "c")]),
      tasksById: new Map(
        [...tasks, task("c")].map((entry) => [entry.id, entry]),
      ),
      isExpanded: () => true,
      maxNestedRows: 1,
    });

    // The nested "a/b" is the row that spends the budget, so it must not
    // advertise a chevron that can reveal nothing.
    expect(rows.find((row) => row.rowId === "a/b")).toMatchObject({
      childCount: 0,
    });
    expect(rows.map((row) => row.rowId)).not.toContain("a/b/c");
  });

  it("ignores a child the view is not rendering", () => {
    // A subtask in another project is not returned by the endpoint, so a
    // chevron would open onto nothing.
    const rows = flatten([task("parent")], [subtask("parent", "elsewhere")]);

    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ childCount: 0, isExpanded: false });
  });

  it("expands only the row that is open", () => {
    const tasks = [task("p1"), task("p2"), task("shared")];
    const rows = flatten(
      tasks,
      [subtask("p1", "shared"), subtask("p2", "shared")],
      (rowId) => rowId === "p1",
    );

    expect(rows).toMatchObject([
      { rowId: "p1", isExpanded: true, childCount: 1 },
      { rowId: "p1/shared" },
      { rowId: "p2", isExpanded: false, childCount: 1 },
      { rowId: "shared" },
    ]);
  });
});
