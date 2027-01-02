import { describe, expect, it } from "vite-plus/test";
import {
  getTaskAssigneeIds,
  getTaskAssignees,
  taskAssigneeFields,
} from "./task-assignees";

const ada = { id: "ada", name: "Ada", image: null };
const ben = { id: "ben", name: "Ben", image: "ben.png" };

describe("task assignees", () => {
  it("prefers the full list", () => {
    expect(
      getTaskAssigneeIds({ assignees: [ada, ben], userId: "ada" }),
    ).toEqual(["ada", "ben"]);
    expect(getTaskAssignees({ assignees: [], userId: "ada" })).toEqual([]);
  });

  it("falls back to the singular fields", () => {
    expect(getTaskAssignees({ userId: "ada", assigneeName: "Ada" })).toEqual([
      ada,
    ]);
    expect(getTaskAssignees({ userId: null })).toEqual([]);
  });

  it("keeps the singular fields in step with the list", () => {
    expect(taskAssigneeFields([ben, ada])).toMatchObject({
      userId: "ben",
      assigneeId: "ben",
      assigneeName: "Ben",
      assigneeImage: "ben.png",
    });
    expect(taskAssigneeFields([]).userId).toBeNull();
  });
});
