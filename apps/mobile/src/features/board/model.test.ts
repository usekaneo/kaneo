import { describe, expect, it, vi } from "vite-plus/test";
import type { BoardData, BoardTask } from "@/lib/api/types";
import {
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
    expect(matches({ ...emptyFilters, query: "LOGIN" }, task(), "kan")).toBe(
      true,
    );
    expect(matches({ ...emptyFilters, query: "KAN-42" }, task(), "kan")).toBe(
      true,
    );
    expect(matches({ ...emptyFilters, query: "#42" }, task(), "kan")).toBe(
      true,
    );
    expect(matches({ ...emptyFilters, query: "signup" }, task(), "kan")).toBe(
      false,
    );
  });

  it("keeps a task due today out of the overdue filter after travel", () => {
    vi.stubEnv("TZ", "America/Los_Angeles");
    vi.useFakeTimers();
    try {
      vi.setSystemTime(new Date("2026-12-01T09:59:59Z"));
      const dueDate = "2026-11-30T10:00:00.000Z";
      const filter = { ...emptyFilters, overdueOnly: true };
      expect(matches(filter, task({ dueDate }), "kan")).toBe(true);
      const selected = task({ dueDate, dueDateTimeZone: "Pacific/Kiritimati" });
      expect(matches(filter, selected, "kan")).toBe(false);
      vi.setSystemTime(new Date("2026-12-01T10:00:00Z"));
      expect(matches(filter, selected, "kan")).toBe(true);
    } finally {
      vi.useRealTimers();
      vi.unstubAllEnvs();
    }
  });

  it("treats tasks without an assignee as unassigned", () => {
    const f = { ...emptyFilters, assignees: [UNASSIGNED] };
    expect(matches(f, task(), "kan")).toBe(true);
    expect(matches(f, task({ assigneeId: "u1" }), "kan")).toBe(false);
  });

  it("treats tasks without a priority as no-priority", () => {
    const f = { ...emptyFilters, priorities: ["no-priority"] };
    expect(matches(f, task(), "kan")).toBe(true);
    expect(matches(f, task({ priority: "high" }), "kan")).toBe(false);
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

  it("matches the displayed project key, including digits, across all lanes", () => {
    const board = {
      ...data,
      slug: "k2",
      archivedTasks: [task({ status: "archived" })],
    };
    const counts = (query: string) =>
      lanes(board, { ...emptyFilters, query }, true, true).map(
        (lane) => lane.tasks.length,
      );
    expect(counts("K2-42")).toEqual([1, 1, 1, 1]);
    expect(counts("k2-42")).toEqual([1, 1, 1, 1]);
    expect(counts("OTHER-42")).toEqual([0, 0, 0, 0]);
    expect(counts("42")).toEqual([1, 1, 1, 1]);
    expect(
      matches({ ...emptyFilters, query: "#" }, task({ number: null }), "kan"),
    ).toBe(false);
  });

  it("keeps archived tasks out of the overdue filter", () => {
    const board = {
      ...data,
      archivedTasks: [task({ status: "archived", dueDate: "2020-01-01" })],
    };
    const result = lanes(
      board,
      { ...emptyFilters, overdueOnly: true },
      false,
      true,
    );
    expect(result.at(-1)?.tasks).toEqual([]);
    expect(result.at(-1)?.total).toBe(1);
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
