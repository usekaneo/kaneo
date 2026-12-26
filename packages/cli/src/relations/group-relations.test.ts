import { describe, expect, it } from "vite-plus/test";
import type {
  RelatedTask,
  TaskRelationWithTasks,
} from "../api/task-relations.js";
import { groupRelations, relationsBetween } from "./group-relations.js";

const task = (id: string, number: number): RelatedTask => ({
  id,
  title: `Task ${id}`,
  status: "to-do",
  isCompleted: false,
  number,
  projectId: "p1",
});

const me = task("me", 3);
const blocked = task("blocked", 8);

let next = 0;
const relation = (
  source: RelatedTask,
  target: RelatedTask,
  relationType: string,
): TaskRelationWithTasks => ({
  id: `r${++next}`,
  sourceTaskId: source.id,
  targetTaskId: target.id,
  relationType,
  sourceTask: source,
  targetTask: target,
});

const context = {
  projectSlugs: new Map([["p1", "kan"]]),
  workspaceId: "w1",
  webUrl: "https://kaneo.test",
};

describe("groupRelations", () => {
  it("orders tickets numerically and preserves extra parents", () => {
    const grouped = groupRelations(
      [
        relation(me, task("child1", 10), "subtask"),
        relation(task("second", 12), me, "subtask"),
        relation(task("parent", 1), me, "subtask"),
        relation(me, task("child2", 4), "subtask"),
      ],
      "me",
      context,
    );
    expect(grouped.parent?.id).toBe("parent");
    expect(grouped.subtasks.map((item) => item.ticketId)).toEqual([
      "KAN-4",
      "KAN-10",
    ]);
    expect(grouped.relations).toMatchObject([
      { type: "subtask-of", direction: "incoming", task: { id: "second" } },
    ]);
  });
});

describe("relationsBetween", () => {
  const pair = [
    relation(me, blocked, "blocks"),
    relation(blocked, me, "related"),
    relation(me, task("other", 9), "related"),
  ];

  it("finds every relation between two tasks in either direction", () => {
    expect(relationsBetween(pair, "me", "blocked", undefined)).toHaveLength(2);
  });

  it("narrows to one type from the first task's side", () => {
    expect(
      relationsBetween(pair, "me", "blocked", "blocks").map(
        (item) => item.relationType,
      ),
    ).toEqual(["blocks"]);
    expect(relationsBetween(pair, "me", "blocked", "blocked-by")).toEqual([]);
  });
});
