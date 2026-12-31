import { expect, test } from "vite-plus/test";
import { MOCK_PROJECTS } from "../components/landing/app-preview/mock-data";
import { type BoardFilters, filterTasks } from "./filter-tasks";

const tasks = MOCK_PROJECTS[0].columns.flatMap((column) => column.tasks);
const filters: BoardFilters = {
  status: null,
  priority: null,
  assignee: null,
  dueDate: null,
  labels: ["lbl-1", "lbl-3"],
};

test("a task can match either selected label but must match the other filters", () => {
  const matches = filterTasks(tasks, filters);
  expect(matches.map((task) => task.id).sort()).toEqual([
    "t-101",
    "t-103",
    "t-106",
  ]);
  const open = filterTasks(tasks, { ...filters, status: ["in-progress"] });
  expect(open.map((task) => task.id)).toEqual(["t-101"]);
});

test("clearing the label filter includes tasks with no labels", () => {
  expect(filterTasks(tasks, { ...filters, labels: null })).toEqual(tasks);
});
