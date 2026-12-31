import { QueryClient } from "@tanstack/react-query";
import { describe, expect, it, vi } from "vite-plus/test";
import type { ProjectWithTasks } from "@/types/project";
import {
  getBoardCacheVersion,
  markBoardCacheChanged,
} from "./board-cache-version";
import { patchBoardTask } from "./patch-board-task";
import { updateBoardTaskCache } from "./update-board-task-cache";

function board() {
  return {
    id: "p",
    columns: [
      {
        id: "todo",
        slug: "todo",
        tasks: [
          {
            id: "a",
            projectId: "p",
            status: "todo",
            title: "old",
            userId: "u",
            assigneeId: "u",
            labels: [{ id: "label" }],
            subtaskCounts: { completed: 1, total: 3 },
          },
        ],
      },
      { id: "doing", slug: "doing", tasks: [] },
    ],
    archivedTasks: [],
    plannedTasks: [],
  } as unknown as ProjectWithTasks;
}

describe("bounded board cache updates", () => {
  it.each([
    [1, ["a", "b", "c", "d"]],
    [null, ["b", "c", "a", "d"]],
  ] as const)(
    "inserts a moved task at position %s in board page order",
    (position, ids) => {
      const current = board();
      const task = { ...current.columns[0].tasks[0], status: "doing" };
      current.columns[1].tasks = [
        { ...task, id: "b", position: 1 },
        { ...task, id: "c", position: 2 },
        { ...task, id: "d", position: null },
      ];
      const updated = patchBoardTask(current, "a", { ...task, position });
      expect(updated?.columns[1].tasks.map(({ id }) => id)).toEqual(ids);
    },
  );

  it.each(["todo", "planned", "archived"])(
    "keeps equally positioned %s tasks in their original order on a title edit",
    (status) => {
      const current = board();
      const original = { ...current.columns[0].tasks[0], status, position: 0 };
      const tasks = [original, { ...original, id: "b" }];
      current.columns[0].tasks = status === "todo" ? tasks : [];
      if (status === "planned") current.plannedTasks = tasks;
      if (status === "archived") current.archivedTasks = tasks;

      const updated = patchBoardTask(current, "a", {
        projectId: "p",
        title: "edited",
      })!;
      const visible =
        status === "planned"
          ? updated.plannedTasks
          : status === "archived"
            ? updated.archivedTasks
            : updated.columns[0].tasks;
      expect(visible.map((task) => task.id)).toEqual(["a", "b"]);
      expect(visible[0].title).toBe("edited");
      expect(visible[1]).toBe(tasks[1]);
      expect(updated.columns[1]).toBe(current.columns[1]);
      expect(tasks[0].title).toBe("old");
    },
  );

  it("invalidates earlier task changes on a board refresh without affecting other projects", () => {
    const client = new QueryClient();
    const before = markBoardCacheChanged(client, "p", "a");
    const other = markBoardCacheChanged(client, "other", "a");
    markBoardCacheChanged(client, "p", "b");
    expect(getBoardCacheVersion(client, "p", "a")).toBe(before);
    markBoardCacheChanged(client, "p");
    expect(getBoardCacheVersion(client, "p", "a")).not.toBe(before);
    expect(markBoardCacheChanged(client, "p", "a")).not.toBe(before);
    expect(getBoardCacheVersion(client, "other", "a")).toBe(other);
  });

  it("ignores an edit to a removed card and sorts genuine position changes", () => {
    const current = board();
    const [first] = current.columns[0].tasks;
    current.columns[0].tasks.push({ ...first, id: "b", position: 1 });
    expect(
      patchBoardTask(current, "gone", { projectId: "p", status: "todo" }),
    ).toBe(current);
    const sorted = patchBoardTask(current, "a", {
      projectId: "p",
      position: 2,
    });
    expect(sorted?.columns[0].tasks.map((task) => task.id)).toEqual(["b", "a"]);
  });

  it("restores a 64 KiB description without losing the assignee or metadata", () => {
    const client = new QueryClient();
    const current = board();
    current.columns[0].tasks[0].descriptionDeferred = true;
    client.setQueryData(["tasks", "p"], current);
    const description = "x".repeat(64 * 1024);
    updateBoardTaskCache(client, "p", "a", { description });
    expect(
      client.getQueryData<ProjectWithTasks>(["tasks", "p"])?.columns[0]
        .tasks[0],
    ).toMatchObject({
      description,
      descriptionDeferred: false,
      assigneeId: "u",
      labels: [{ id: "label" }],
      subtaskCounts: { completed: 1, total: 3 },
    });
    client.clear();
  });

  it("lets a pending board load finish and applies only the newest local edit afterward", async () => {
    const client = new QueryClient();
    let finish!: (value: ProjectWithTasks) => void;
    const loading = client.fetchQuery({
      queryKey: ["tasks", "p"],
      queryFn: () =>
        new Promise<ProjectWithTasks>((resolve) => {
          finish = resolve;
        }),
    });
    updateBoardTaskCache(client, "p", "a", { title: "first" });
    updateBoardTaskCache(client, "p", "a", { title: "latest" });
    expect(client.getQueryState(["tasks", "p"])?.fetchStatus).toBe("fetching");
    finish(board());
    await loading;
    expect(
      client.getQueryData<ProjectWithTasks>(["tasks", "p"])?.columns[0].tasks[0]
        .title,
    ).toBe("latest");
    client.clear();
  });

  it("keeps a partial edit in the current column when statuses repeat", () => {
    const current = board();
    current.columns[0].columnId = "second";
    current.columns.unshift({
      ...current.columns[0],
      columnId: "first",
      tasks: [],
    });
    const updated = patchBoardTask(current, "a", {
      projectId: "p",
      title: "new",
    });
    expect(updated?.columns[0].tasks).toEqual([]);
    expect(updated?.columns[1].tasks).toMatchObject([
      { id: "a", title: "new" },
    ]);
  });

  it("uses the refreshed column ID even when a move keeps the status", () => {
    const current = board();
    current.columns[0].columnId = "first";
    current.columns.push({
      ...current.columns[0],
      columnId: "second",
      tasks: [],
    });
    const updated = patchBoardTask(current, "a", {
      projectId: "p",
      status: "todo",
      columnId: "second",
    });
    expect(updated?.columns[0].tasks).toEqual([]);
    expect(updated?.columns[2].tasks).toMatchObject([{ id: "a" }]);
  });

  it("moves a refreshed task by column slug and removes tasks moved out of the project", () => {
    const current = board();
    current.columns[0].tasks[0].columnId = "todo-id";
    current.columns[1].columnId = "doing-id";
    const moved = patchBoardTask(current, "a", {
      projectId: "p",
      status: "doing",
    })!;
    expect(moved.columns[0].tasks).toHaveLength(0);
    expect(moved.columns[1].tasks).toMatchObject([
      { id: "a", columnId: "doing-id" },
    ]);
    expect(
      patchBoardTask(moved, "a", { projectId: "other" })?.columns[1].tasks,
    ).toHaveLength(0);
  });
});

it("rejects a late mutation response after a newer socket patch", () => {
  const client = new QueryClient();
  client.setQueryData(["tasks", "p"], board());
  const version = markBoardCacheChanged(client, "p", "a");
  const invalidate = vi.spyOn(client, "invalidateQueries");
  markBoardCacheChanged(client, "p", "a");
  client.setQueryData(
    ["tasks", "p"],
    patchBoardTask(board(), "a", { projectId: "p", title: "remote" }),
  );
  updateBoardTaskCache(client, "p", "a", { title: "late response" }, version);
  expect(
    client.getQueryData<ProjectWithTasks>(["tasks", "p"])?.columns[0].tasks[0]
      .title,
  ).toBe("remote");
  expect(invalidate).toHaveBeenCalledWith({ queryKey: ["tasks", "p"] });
  client.clear();
});
it("defers descriptions exceeding the UTF-8 board limit", () => {
  const updated = patchBoardTask(board(), "a", {
    projectId: "p",
    description: "😀".repeat(20000),
  });
  expect(updated?.columns[0].tasks[0]).toMatchObject({
    description: null,
    descriptionDeferred: true,
  });
});
