import { describe, expect, it } from "vite-plus/test";
import type { BoardData, BoardTask, WorkspaceMember } from "@/lib/api/types";
import {
  assigneeLanes,
  assigneeTaskCounts,
  emptyFilters,
  endPosition,
  filterCount,
  lanes,
  matches,
  UNASSIGNED,
} from "./model";

function task(overrides: Partial<BoardTask> = {}): BoardTask {
  return {
    id: "t1",
    title: "Fix login redirect",
    number: 42,
    status: "to-do",
    projectId: "p1",
    ...overrides,
  };
}

describe("matches", () => {
  it("finds tasks by title or ticket number", () => {
    expect(matches({ ...emptyFilters, query: "LOGIN" }, task())).toBe(true);
    expect(matches({ ...emptyFilters, query: "KAN-42" }, task())).toBe(true);
    expect(matches({ ...emptyFilters, query: "#42" }, task())).toBe(true);
    expect(matches({ ...emptyFilters, query: "signup" }, task())).toBe(false);
  });

  it("treats tasks without an assignee as unassigned", () => {
    const f = { ...emptyFilters, assignees: [UNASSIGNED] };
    expect(matches(f, task())).toBe(true);
    expect(matches(f, task({ assigneeId: "u1" }))).toBe(false);
  });

  it("treats tasks without a priority as no-priority", () => {
    const f = { ...emptyFilters, priorities: ["no-priority"] };
    expect(matches(f, task())).toBe(true);
    expect(matches(f, task({ priority: "high" }))).toBe(false);
  });
});

describe("filterCount", () => {
  it("counts every active filter except the text query", () => {
    expect(
      filterCount({
        ...emptyFilters,
        query: "x",
        labels: ["bug"],
        overdueOnly: true,
      }),
    ).toBe(2);
  });
});

describe("lanes", () => {
  const data: BoardData = {
    id: "p1",
    name: "Kaneo",
    slug: "kan",
    workspaceId: "w1",
    columns: [
      { id: "c1", slug: "to-do", name: "To do", tasks: [task()] },
      {
        id: "c2",
        slug: "done",
        name: "Done",
        isFinal: true,
        tasks: [task({ id: "t2", title: "Ship it" })],
      },
    ],
    plannedTasks: [task({ id: "t3", status: "planned" })],
    archivedTasks: [],
  };

  it("adds planned and archived lanes only when asked", () => {
    expect(
      lanes(data, emptyFilters, false, false).map((l) => l.status),
    ).toEqual(["to-do", "done"]);
    expect(lanes(data, emptyFilters, true, true).map((l) => l.status)).toEqual([
      "planned",
      "to-do",
      "done",
      "archived",
    ]);
  });

  it("filters tasks but keeps the unfiltered total", () => {
    const [todo, done] = lanes(
      data,
      { ...emptyFilters, query: "ship" },
      false,
      false,
    );
    expect(todo.tasks).toHaveLength(0);
    expect(todo.total).toBe(1);
    expect(done.tasks).toHaveLength(1);
    expect(done.isFinal).toBe(true);
  });

  it("does not treat tasks in a final lane as overdue", () => {
    const overdueData: BoardData = {
      ...data,
      columns: [
        {
          id: "c1",
          slug: "to-do",
          name: "To do",
          tasks: [task({ id: "t1", dueDate: "2020-01-01" })],
        },
        {
          id: "c2",
          slug: "done",
          name: "Done",
          isFinal: true,
          tasks: [task({ id: "t2", status: "done", dueDate: "2020-01-01" })],
        },
      ],
    };
    const [todo, done] = lanes(
      overdueData,
      { ...emptyFilters, overdueOnly: true },
      false,
      false,
    );
    expect(todo.tasks).toHaveLength(1);
    expect(done.tasks).toHaveLength(0);
  });
});

describe("endPosition", () => {
  const data: BoardData = {
    id: "p1",
    name: "Kaneo",
    slug: "kan",
    workspaceId: "w1",
    columns: [
      {
        id: "c1",
        slug: "to-do",
        name: "To do",
        tasks: [task({ position: 7 }), task({ id: "t2", position: 3 })],
      },
      { id: "c2", slug: "done", name: "Done", tasks: [] },
    ],
    plannedTasks: [task({ id: "t3", status: "planned", position: null })],
    archivedTasks: [],
  };

  it("places a moved task after every task in the destination", () => {
    expect(endPosition(data, "to-do")).toBe(8);
    expect(endPosition(data, "done")).toBe(0);
    expect(endPosition(data, "planned")).toBe(1);
    expect(endPosition(data, "archived")).toBe(0);
  });
});

describe("assigneeLanes", () => {
  const members: WorkspaceMember[] = [
    { id: "u1", name: "Alice", email: "a@test.com", role: "member" },
    { id: "u2", name: "Bob", email: "b@test.com", role: "member" },
  ];
  const data: BoardData = {
    id: "p1",
    name: "Kaneo",
    slug: "kan",
    workspaceId: "w1",
    columns: [
      {
        id: "c1",
        slug: "to-do",
        name: "To do",
        tasks: [
          task({ id: "t1", assigneeId: "u2", assigneeName: "Bob" }),
          task({ id: "t2", assigneeId: null }),
        ],
      },
      {
        id: "c2",
        slug: "done",
        name: "Done",
        isFinal: true,
        tasks: [
          task({
            id: "t3",
            status: "done",
            assigneeId: "u1",
            assigneeName: "Alice",
          }),
        ],
      },
    ],
    plannedTasks: [],
    archivedTasks: [],
  };

  it("groups tasks by assignee with the same status columns and counts", () => {
    const statusLanes = lanes(data, emptyFilters, false, false);
    expect(assigneeTaskCounts(statusLanes)).toEqual({
      u2: 1,
      u1: 1,
      [UNASSIGNED]: 1,
    });

    const grouped = assigneeLanes(statusLanes, members);
    expect(grouped.map((g) => g.id)).toEqual(["u1", "u2", UNASSIGNED]);
    expect(grouped[0].statuses.map((s) => s.status)).toEqual(["to-do", "done"]);
    expect(grouped[0].statuses[1].tasks.map((t) => t.id)).toEqual(["t3"]);
    expect(grouped[2].isUnassigned).toBe(true);
    expect(grouped[2].statuses[0].tasks.map((t) => t.id)).toEqual(["t2"]);
  });

  it("narrows assignee lanes when assignees filter is active", () => {
    const statusLanes = lanes(
      data,
      { ...emptyFilters, assignees: ["u2"] },
      false,
      false,
    );
    const grouped = assigneeLanes(statusLanes, members, ["u2"]);
    expect(grouped.map((g) => g.id)).toEqual(["u2"]);
  });
});
