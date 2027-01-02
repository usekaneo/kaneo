import { expect, it } from "vite-plus/test";
import type Task from "@/types/task";
import { getNestedIds } from "./get-nested-ids";
import { nestColumnTasks } from "./nest-column-tasks";

const task = (id: string, ...parents: string[]) =>
  ({
    id,
    subtaskParents: parents.map((parent) => ({ id: parent })),
  }) as Task;

const outline = (...args: Parameters<typeof nestColumnTasks>) =>
  nestColumnTasks(...args).map(
    (row) => `${"-".repeat(row.depth)}${row.task.id}`,
  );

it("places each subtask once, below its parent", () => {
  const tasks = [task("child", "a"), task("a"), task("grandchild", "child")];
  expect(outline([...tasks, task("b")])).toEqual([
    "a",
    "-child",
    "--grandchild",
    "b",
  ]);
  expect(nestColumnTasks(tasks)[0].nestedCount).toBe(2);
});

it("keeps a subtask's own card when its parent is not in the column", () => {
  expect(outline([task("child", "filtered-or-elsewhere"), task("b")])).toEqual([
    "child",
    "b",
  ]);
});

it("nests under the first parent shown when a task has several", () => {
  const tasks = [task("a"), task("b"), task("child", "gone", "b", "a")];
  expect(outline(tasks)).toEqual(["a", "b", "-child"]);
});

it("counts collapsed cards and keeps the dragged card mounted", () => {
  const tasks = [task("a"), task("child", "a")];
  const isExpanded = () => false;
  expect(outline(tasks, { isExpanded })).toEqual(["a"]);
  expect(nestColumnTasks(tasks, { isExpanded })[0].nestedCount).toBe(1);
  expect(outline(tasks, { isExpanded, activeTaskId: "child" })).toEqual([
    "a",
    "-child",
  ]);
});

it("never loses a card to a relation cycle", () => {
  const tasks = [task("a", "b"), task("b", "a"), task("self", "self")];
  expect(
    outline(tasks)
      .map((id) => id.replaceAll("-", ""))
      .sort(),
  ).toEqual(["a", "b", "self"]);
});

it("finds the cards a dragged parent carries", () => {
  const tasks = [task("a"), task("c", "a"), task("d", "c"), task("b")];
  expect(getNestedIds(tasks, "a")).toEqual(["c", "d"]);
  expect(getNestedIds(tasks, "b")).toEqual([]);
});
