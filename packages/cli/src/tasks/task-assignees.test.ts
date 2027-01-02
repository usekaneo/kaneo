import { describe, expect, it } from "vite-plus/test";
import { assigneeNames, taskAssignees } from "./task-assignees.js";

const first = { assigneeId: "u1", assigneeName: "Ada" };

describe("taskAssignees", () => {
  it("lists everyone, or the single assignee of an older server", () => {
    const all = [
      { id: "u1", name: "Ada" },
      { id: "u2", name: "Ben" },
    ];
    expect(assigneeNames(taskAssignees({ ...first, assignees: all }))).toBe(
      "Ada, Ben",
    );
    expect(taskAssignees(first)).toEqual([{ id: "u1", name: "Ada" }]);
    expect(taskAssignees({ assigneeId: null, assigneeName: null })).toEqual([]);
  });
});
