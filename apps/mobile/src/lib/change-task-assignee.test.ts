import { beforeEach, expect, it, vi } from "vite-plus/test";
import { changeTaskAssignee } from "./change-task-assignee";

const api = vi.hoisted(() => ({
  updateAssignee: vi.fn(),
  addAssignee: vi.fn(),
  removeAssignee: vi.fn(),
}));
vi.mock("./api/endpoints", () => ({ api }));

beforeEach(() => vi.clearAllMocks());

const task = { id: "t", assignees: [{ id: "ada", name: "Ada" }] };

it("adds and removes one person", () => {
  void changeTaskAssignee(task, "ben");
  expect(api.addAssignee).toHaveBeenCalledWith("t", "ben");
  void changeTaskAssignee(task, "ada");
  expect(api.removeAssignee).toHaveBeenCalledWith("t", "ada");
  expect(api.updateAssignee).not.toHaveBeenCalled();
});

it("replaces the assignee when clearing or on a single-assignee server", () => {
  void changeTaskAssignee(task, null);
  expect(api.updateAssignee).toHaveBeenLastCalledWith("t", null);
  void changeTaskAssignee({ id: "t" }, "ben");
  expect(api.updateAssignee).toHaveBeenLastCalledWith("t", "ben");
});
