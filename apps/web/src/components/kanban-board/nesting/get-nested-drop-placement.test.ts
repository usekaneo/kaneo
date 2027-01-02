import { expect, it } from "vite-plus/test";
import type Task from "@/types/task";
import { getNestedDropPlacement } from "./get-nested-drop-placement";
import { nestColumnTasks } from "./nest-column-tasks";

const task = (id: string, parent?: string) =>
  ({ id, subtaskParents: parent ? [{ id: parent }] : [] }) as unknown as Task;
const rows = nestColumnTasks([
  task("a"),
  task("p"),
  task("c1", "p"),
  task("c2", "p"),
  task("b"),
]);

it.each([
  ["a", "p", "b", false],
  ["a", "c1", "b", false],
  ["a", "b", "b", true],
  ["b", "c2", "p", true],
  ["b", "p", "p", false],
  ["c1", "c2", "c2", true],
  ["c2", "a", "c1", false],
  ["c1", "b", "c2", true],
])("drops %s on %s beside %s", (active, over, overId, insertAfterTarget) => {
  expect(getNestedDropPlacement(rows, active, over)).toEqual({
    overId,
    insertAfterTarget,
  });
});

it("has nowhere to put a subtask without siblings", () => {
  const family = nestColumnTasks([task("p"), task("c", "p"), task("b")]);
  expect(getNestedDropPlacement(family, "c", "b")).toBeNull();
});
