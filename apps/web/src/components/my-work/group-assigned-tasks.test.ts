import { describe, expect, it } from "vite-plus/test";
import type { AssignedTask } from "@/fetchers/task/get-assigned-tasks";
import { getDueBucket } from "./due-bucket";
import {
  groupAssignedTasksByDueDate,
  groupAssignedTasksByProject,
} from "./group-assigned-tasks";

const now = new Date(2026, 9, 2, 15, 0);

function task(
  id: string,
  dueDate: Date | null,
  projectId = "project-1",
): AssignedTask {
  return {
    id,
    projectId,
    number: 1,
    title: id,
    status: "to-do",
    statusName: "To Do",
    statusIcon: null,
    priority: "medium",
    dueDate: dueDate ? dueDate.toISOString() : null,
    projectName: projectId,
    projectSlug: "WEB",
    projectIcon: null,
    labels: [],
  };
}

describe("getDueBucket", () => {
  it("uses each deadline's time zone to distinguish overdue work from today's work", () => {
    const instant = new Date("2026-04-06T17:00:00Z");
    const east = {
      ...task("east", new Date("2026-04-05T17:00:00Z")),
      dueDateTimeZone: "Asia/Bangkok",
    };
    const west = {
      ...task("west", new Date("2026-04-06T07:00:00Z")),
      dueDateTimeZone: "America/Los_Angeles",
    };
    expect(groupAssignedTasksByDueDate([west, east], instant)).toEqual([
      { id: "overdue", bucket: "overdue", tasks: [east] },
      { id: "today", bucket: "today", tasks: [west] },
    ]);
  });

  it("uses the supplied calendar day and leaves invalid deadlines ungrouped", () => {
    expect(getDueBucket("2026-10-02", now)).toBe("today");
    expect(getDueBucket("2026-02-29", now)).toBe("noDueDate");
  });
});

describe("groupAssignedTasksByDueDate", () => {
  it("groups local midnight and seven-day boundaries in urgency order", () => {
    const overdue = task("late", new Date(2026, 9, 1, 23, 55));
    const today = task("today", new Date(2026, 9, 2, 0, 5));
    const week = task("week", new Date(2026, 9, 9, 12));
    const later = task("later", new Date(2026, 9, 10, 12));
    const undated = task("undated", null);
    const groups = groupAssignedTasksByDueDate(
      [undated, later, week, today, overdue],
      now,
    );

    expect(groups.map(({ bucket, tasks }) => [bucket, tasks])).toEqual([
      ["overdue", [overdue]],
      ["today", [today]],
      ["thisWeek", [week]],
      ["later", [later]],
      ["noDueDate", [undated]],
    ]);
  });
});

describe("groupAssignedTasksByProject", () => {
  it("keeps projects in the order their first task appears", () => {
    const groups = groupAssignedTasksByProject([
      task("a", null, "api"),
      task("b", null, "web"),
      task("c", null, "api"),
    ]);

    expect(groups.map((group) => group.id)).toEqual(["api", "web"]);
    expect(groups[0].tasks.map((item) => item.id)).toEqual(["a", "c"]);
  });
});
