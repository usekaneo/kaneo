import { expect, it } from "vite-plus/test";
import type { ProjectWithTasks } from "@/types/project";
import { getBlockedTaskIds } from "./get-blocked-task-ids";

const project = {
  columns: [
    { isFinal: false, tasks: [{ id: "open" }, { id: "target" }] },
    { isFinal: true, tasks: [{ id: "done" }] },
  ],
  plannedTasks: [{ id: "planned" }],
  archivedTasks: [{ id: "archived" }],
} as unknown as ProjectWithTasks;

const blocks = (sourceTaskId: string, targetTaskId = "target") => ({
  sourceTaskId,
  targetTaskId,
  relationType: "blocks",
});

it.each(["open", "planned"])("blocks a task behind an %s task", (blocker) => {
  expect(getBlockedTaskIds([blocks(blocker)], project)).toEqual(
    new Set(["target"]),
  );
});

it.each(["done", "archived", "missing"])(
  "does not block a task behind a %s task",
  (blocker) => {
    expect(getBlockedTaskIds([blocks(blocker)], project).size).toBe(0);
  },
);

it("does not mark a finished task", () => {
  expect(getBlockedTaskIds([blocks("open", "done")], project).size).toBe(0);
});

it("ignores other relation types", () => {
  const related = { ...blocks("open"), relationType: "related" };
  expect(getBlockedTaskIds([related], project).size).toBe(0);
});
