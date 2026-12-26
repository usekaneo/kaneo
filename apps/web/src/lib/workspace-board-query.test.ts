import { describe, expect, it, vi } from "vite-plus/test";
import type { BoardFilters } from "@/lib/task-filters/board-filters";
import { taskMatchesFilters } from "@/lib/task-filters/task-matches-filters";
import type Task from "@/types/task";
import { matchesWorkspaceBoardQuery } from "./workspace-board/matches-workspace-board-query";
import { toWorkspaceBoardQuery } from "./workspace-board-query";

const empty: BoardFilters = {
  status: null,
  priority: null,
  assignee: null,
  dueDate: null,
  labels: null,
  customFields: null,
  project: null,
};

describe("toWorkspaceBoardQuery", () => {
  it("sends nothing but the completion flag when no filter is set", () => {
    expect(toWorkspaceBoardQuery(empty, false)).toEqual({
      includeCompleted: "false",
    });
  });

  it("joins multi-value filters with commas", () => {
    expect(
      toWorkspaceBoardQuery(
        {
          ...empty,
          project: ["p1", "p2"],
          assignee: ["unassigned", "u1"],
          status: ["to-do"],
          priority: ["high", "urgent"],
          labels: ["l1"],
        },
        true,
      ),
    ).toEqual({
      projectIds: "p1,p2",
      assigneeIds: "unassigned,u1",
      status: "to-do",
      priority: "high,urgent",
      labelIds: "l1",
      includeCompleted: "true",
    });
  });

  it("turns this and next week into one date range", () => {
    // Wednesday 2026-10-07; weeks start on Monday.
    const now = new Date(2026, 9, 7, 12);
    const query = toWorkspaceBoardQuery(
      { ...empty, dueDate: ["dueThisWeek", "dueNextWeek"] },
      false,
      { now, weekStartsOn: 1 },
    );
    expect(query.dueDateFilterTimeZone).toBe(
      Intl.DateTimeFormat().resolvedOptions().timeZone,
    );
    expect(query.dueAfter).toBe(new Date(2026, 9, 5).toISOString());
    expect(query.dueBefore).toBe(
      new Date(2026, 9, 18, 23, 59, 59, 999).toISOString(),
    );
  });

  it("keeps week filtering on the client when the browser reports no zone", () => {
    const options = Intl.DateTimeFormat().resolvedOptions();
    const resolved = vi
      .spyOn(Intl.DateTimeFormat.prototype, "resolvedOptions")
      .mockReturnValue({ ...options, timeZone: "" });
    try {
      const query = toWorkspaceBoardQuery(
        { ...empty, project: ["p"], dueDate: ["dueThisWeek"] },
        false,
      );
      expect(query).toEqual({ projectIds: "p", includeCompleted: "false" });
    } finally {
      resolved.mockRestore();
    }
  });

  it("checks the exact week again after a zone change on the same instant", () => {
    const today = new Date(2026, 9, 7);
    const filters = { ...empty, dueDate: ["dueThisWeek"] };
    const query = toWorkspaceBoardQuery(filters, false, { now: today });
    const context = {
      weekStartsOn: 1 as const,
      today,
      getCustomFieldValues: () => [],
    };
    const monday = {
      dueDate: "2026-10-04T10:00:00.000Z",
      dueDateTimeZone: "Pacific/Kiritimati",
    } as Task;
    const sunday = { ...monday, dueDateTimeZone: "UTC" };
    expect(matchesWorkspaceBoardQuery(monday, query)).toBe(true);
    expect(matchesWorkspaceBoardQuery(sunday, query)).toBe(false);
    expect(taskMatchesFilters(monday, filters, context)).toBe(true);
    expect(taskMatchesFilters(sunday, filters, context)).toBe(false);
  });

  it("leaves negated subjects to the client", () => {
    expect(
      toWorkspaceBoardQuery(
        {
          ...empty,
          assignee: ["u1"],
          project: ["p1"],
          labels: ["l1"],
          dueDate: ["dueThisWeek"],
          negated: ["assignee", "labels", "dueDate"],
        },
        false,
      ),
    ).toEqual({ projectIds: "p1", includeCompleted: "false" });
  });

  it("sends one label id per selected label group", () => {
    const labels = [
      { id: "w1", name: "Bug", color: "red" },
      { id: "t1", name: "Bug", color: "red" },
      { id: "t2", name: "Bug", color: "red" },
      { id: "w2", name: "Docs", color: "blue" },
    ];
    expect(
      toWorkspaceBoardQuery({ ...empty, labels: ["w1", "t1", "t2"] }, false, {
        labels,
      }).labelIds,
    ).toBe("w1");
  });

  it("keeps undated tasks a client-side filter", () => {
    const query = toWorkspaceBoardQuery(
      { ...empty, dueDate: ["noDueDate", "dueThisWeek"] },
      false,
    );
    expect(query.dueAfter).toBeUndefined();
    expect(query.dueBefore).toBeUndefined();
  });

  it("keeps a week next to a custom date condition a client-side filter", () => {
    const query = toWorkspaceBoardQuery(
      { ...empty, dueDate: ["dueThisWeek", "after:2026-12-01"] },
      false,
    );
    expect(query.dueAfter).toBeUndefined();
    expect(query.dueBefore).toBeUndefined();
  });
});
