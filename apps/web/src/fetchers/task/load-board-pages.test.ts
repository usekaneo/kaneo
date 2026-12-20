import { describe, expect, it, vi } from "vite-plus/test";
import type { ProjectWithTasks } from "@/types/project";
import type Task from "@/types/task";
import { loadBoardPages } from "./load-board-pages";

function task(id: string, status = "to-do"): Task {
  return {
    id,
    title: id,
    description: `${id} searchable description`,
    number: 1,
    status,
    priority: "low",
    startDate: null,
    dueDate: null,
    position: 1,
    createdAt: "2020-01-01T00:00:00Z",
    userId: null,
    assigneeId: null,
    assigneeName: null,
    projectId: "project",
    labels: [{ id: `label-${id}`, name: id, color: "red" }],
    externalLinks: [],
  };
}
function board(id: string): ProjectWithTasks {
  return {
    id: "project",
    name: "Project",
    slug: "project",
    icon: null,
    description: null,
    isPublic: false,
    workspaceId: "workspace",
    columns: [
      {
        id: "to-do",
        slug: "to-do",
        name: "To do",
        icon: null,
        isFinal: false,
        tasks: [task(id)],
      },
    ],
    plannedTasks: [task(`planned-${id}`, "planned")],
    archivedTasks: [task(`archived-${id}`, "archived")],
  };
}
function page(number: number, totalPages = 3) {
  return {
    data: board(String(number)),
    pagination: {
      page: number,
      pageSize: 3,
      totalPages,
      total: totalPages * 3,
    },
  };
}
describe("complete board loading through bounded pages", () => {
  it.each([
    ["labels", {}],
    ["externalLinks", [null]],
    ["labels", [{ id: "incomplete" }]],
    ["externalLinks", "not a list"],
  ] as const)(
    "rejects malformed %s before publishing a broken snapshot",
    async (key, value) => {
      const invalid = page(1, 1);
      Object.assign(invalid.data.columns[0].tasks[0], { [key]: value });
      const progress = vi.fn();
      await expect(
        loadBoardPages(async () => invalid, undefined, progress),
      ).rejects.toThrow();
      expect(progress).not.toHaveBeenCalled();
    },
  );

  it("checks virtual lists on later pages before merging them", async () => {
    const invalid = page(2, 2);
    Object.assign(invalid.data.plannedTasks[0], { labels: {} });
    const progress = vi.fn();
    await expect(
      loadBoardPages(
        async (n) => (n === 1 ? page(1, 2) : invalid),
        undefined,
        progress,
      ),
    ).rejects.toThrow();
    expect(progress).toHaveBeenCalledTimes(1);
  });

  it("rejects a repeated page instead of returning an incomplete board", async () => {
    const load = vi.fn(async () => page(1, 2));
    await expect(loadBoardPages(load)).rejects.toThrow();
    expect(load).toHaveBeenCalledTimes(2);
  });

  it("retains the private column ID on every page without exposing public page keys as IDs", async () => {
    const board = await loadBoardPages(async (number) => {
      const current = page(number, 2);
      current.data.columns[0].columnId = "assigned";
      current.data.columns.push({
        ...current.data.columns[0],
        columnId: undefined,
        pageKey: "opaque",
        tasks: [task("other")],
      });
      return current;
    });
    expect(board.columns[0].tasks.map((item) => item.columnId)).toEqual([
      "assigned",
      "assigned",
    ]);
    expect(board.columns[1].tasks[0].columnId).toBeUndefined();
  });

  it("publishes the first page before a slow continuation and keeps snapshots immutable", async () => {
    let finish!: (value: ReturnType<typeof page>) => void;
    const snapshots: ProjectWithTasks[] = [];
    const load = vi
      .fn()
      .mockResolvedValueOnce(page(1, 2))
      .mockImplementationOnce(
        () =>
          new Promise((resolve) => {
            finish = resolve;
          }),
      );
    const loading = loadBoardPages(load, undefined, (board) =>
      snapshots.push(board),
    );
    await Promise.resolve();
    await Promise.resolve();
    expect(snapshots[0].columns[0].tasks.map((task) => task.id)).toEqual(["1"]);
    finish(page(2, 2));
    await loading;
    expect(snapshots.at(-1)?.columns[0].tasks.map((task) => task.id)).toEqual([
      "1",
      "2",
    ]);
    expect(snapshots[0].columns[0].tasks).toHaveLength(1);
  });
  it("loads sequentially and merges every column, planned and archived task with its complete fields", async () => {
    let active = 0;
    let peak = 0;
    const load = vi.fn(async (number: number) => {
      active++;
      peak = Math.max(peak, active);
      await Promise.resolve();
      active--;
      return page(number);
    });
    const result = await loadBoardPages(load);
    expect(load.mock.calls).toEqual([[1], [2], [3]]);
    expect(peak).toBe(1);
    expect(result.columns[0].tasks.map((task) => task.id)).toEqual([
      "1",
      "2",
      "3",
    ]);
    expect(result.plannedTasks.map((task) => task.id)).toEqual([
      "planned-1",
      "planned-2",
      "planned-3",
    ]);
    expect(result.archivedTasks).toHaveLength(3);
    expect(result.columns[0].tasks[2]).toMatchObject({
      description: "3 searchable description",
      labels: [{ id: "label-3" }],
    });
  });
  it("collects all related pages without dropping or duplicating labels, links or late columns", async () => {
    const load = vi.fn(async (number: number, relatedPage = 1) => {
      const response = page(number, 2);
      response.data.columns[0].position = 200;
      response.data.columns[0].tasks[0].labels = [
        { id: `label-${number}-${relatedPage}`, name: "Label", color: "red" },
      ];
      response.data.columns[0].tasks[0].externalLinks = [
        {
          id: `link-${number}-${relatedPage}`,
          taskId: String(number),
          integrationId: "integration",
          resourceType: "issue",
          externalId: "1",
          url: "https://example.com",
          title: null,
          metadata: null,
        },
      ];
      response.data.columns.push({
        id: `column-${relatedPage}`,
        slug: `column-${relatedPage}`,
        name: "Column",
        icon: null,
        isFinal: false,
        position: relatedPage,
        tasks: [],
      });
      return {
        ...response,
        pagination: {
          ...response.pagination,
          relatedTotalPages: relatedPage === 1 ? 3 : 999,
        },
      };
    });
    const result = await loadBoardPages(load);
    expect(load.mock.calls).toEqual([[1], [1, 2], [1, 3], [2], [2, 2], [2, 3]]);
    expect(result.columns.map((column) => column.id)).toEqual([
      "column-1",
      "column-2",
      "column-3",
      "to-do",
    ]);
    for (const [index, value] of result.columns[3].tasks.entries()) {
      expect(value.labels?.map((label) => label.id)).toEqual(
        [1, 2, 3].map((n) => `label-${index + 1}-${n}`),
      );
      expect(value.externalLinks).toHaveLength(3);
    }
    expect(result.plannedTasks).toHaveLength(2);
    expect(result.archivedTasks).toHaveLength(2);
  });
  it("rejects a failed related continuation instead of exposing a partially hydrated board", async () => {
    const first = page(1, 1);
    const load = vi
      .fn()
      .mockResolvedValueOnce({
        ...first,
        pagination: { ...first.pagination, relatedTotalPages: 2 },
      })
      .mockRejectedValueOnce(new Error("related failed"));
    await expect(loadBoardPages(load)).rejects.toThrow("related failed");
  });
  it("does not expose an incomplete board as success when a later page fails", async () => {
    const load = vi
      .fn()
      .mockResolvedValueOnce(page(1))
      .mockRejectedValueOnce(new Error("permission revoked"));
    await expect(loadBoardPages(load)).rejects.toThrow("permission revoked");
    expect(load).toHaveBeenCalledTimes(2);
  });
  it("honors cancellation and stops scheduling pages after the active request", async () => {
    const controller = new AbortController();
    const load = vi.fn(async (number: number) => {
      if (number === 2) controller.abort();
      return page(number);
    });
    await expect(loadBoardPages(load, controller.signal)).rejects.toThrow();
    expect(load).toHaveBeenCalledTimes(2);
  });
  it("uses the first page's work boundary and deduplicates tasks moved across pages", async () => {
    const load = vi.fn(async (number: number) => ({
      ...page(number, number === 1 ? 2 : 100000),
      data: board("same-task"),
    }));
    const result = await loadBoardPages(load);
    expect(load).toHaveBeenCalledTimes(2);
    expect(result.columns[0].tasks).toHaveLength(1);
  });
  it("includes newly encountered columns instead of dropping their tasks", async () => {
    const load = vi.fn(async (number: number) => {
      const next = page(number, 2);
      if (number === 2)
        next.data.columns[0] = {
          ...next.data.columns[0],
          id: "new",
          slug: "new",
          tasks: [task("late", "new")],
        };
      return next;
    });
    const result = await loadBoardPages(load);
    expect(result.columns.map((column) => column.id)).toEqual(["to-do", "new"]);
    expect(result.columns[1].tasks[0].id).toBe("late");
  });
});

it("keeps progress cloning linear across large task and related-page loads", async () => {
  const snapshots: ProjectWithTasks[] = [];
  const pages = 128;
  const relatedPages = 8;
  const result = await loadBoardPages(
    async (number, related = 1) => {
      const next = page(number, pages);
      next.data.columns[0].tasks[0].labels = [
        { id: `label-${number}-${related}`, name: "Label", color: "red" },
      ];
      return {
        ...next,
        pagination: { ...next.pagination, relatedTotalPages: relatedPages },
      };
    },
    undefined,
    (snapshot) => snapshots.push(snapshot),
  );
  const weight = (snapshot: ProjectWithTasks) =>
    [
      ...snapshot.columns.flatMap((column) => column.tasks),
      ...snapshot.plannedTasks,
      ...snapshot.archivedTasks,
    ].reduce(
      (count, task) =>
        count +
        1 +
        (task.labels?.length ?? 0) +
        (task.externalLinks?.length ?? 0),
      0,
    );
  expect(snapshots.length).toBeLessThan(16);
  expect(
    snapshots.reduce((count, snapshot) => count + weight(snapshot), 0),
  ).toBeLessThan(weight(result) * 4);
  expect(snapshots[0].columns[0].tasks).toHaveLength(1);
  expect(snapshots.at(-1)?.columns[0].tasks).toHaveLength(pages);
  expect(result.columns[0].tasks.at(-1)?.labels).toHaveLength(relatedPages);
});

it("retains distinct columns that share a slug across metadata pages", async () => {
  const first = page(1, 1);
  first.data.columns[0].columnId = "first";
  const second = page(1, 1);
  second.data.columns[0].columnId = "second";
  const loaded = await loadBoardPages(async (_, related) =>
    related
      ? second
      : {
          ...first,
          pagination: { ...first.pagination, relatedTotalPages: 2 },
        },
  );
  expect(loaded.columns.map((column) => column.columnId)).toEqual([
    "first",
    "second",
  ]);
});

it("separates identical public columns and rejoins repeats using their page keys", async () => {
  const result = await loadBoardPages(async (_, related = 1) => {
    const next = page(1, 1);
    const key = related === 2 ? "two" : "one";
    const column = next.data.columns[0];
    Object.assign(column, { pageKey: key });
    column.tasks = [task(key)];
    next.data.isPublic = true;
    return {
      data: next.data,
      pagination: { ...next.pagination, relatedTotalPages: 3 },
    };
  });
  expect(
    result.columns.map((column) => column.tasks.map((item) => item.id)),
  ).toEqual([["one"], ["two"]]);
});

it("keeps same-slug public columns separate across metadata pages without private IDs", async () => {
  const loaded = await loadBoardPages(async (_, related = 1) => {
    const next = page(1, 1);
    const column = next.data.columns[0];
    column.name = related === 1 ? "First" : "Second";
    column.tasks = [task(column.name)];
    next.data.isPublic = true;
    return {
      data: next.data,
      pagination: { ...next.pagination, relatedTotalPages: 2 },
    };
  });
  expect(
    loaded.columns.map((column) => column.tasks.map(({ id }) => id)),
  ).toEqual([["First"], ["Second"]]);
});
