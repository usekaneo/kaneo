import { Result } from "effect";
import { expect, it } from "vite-plus/test";
import { resolvedTask } from "../../task-view/test-task-view.js";
import { runCommand } from "../../testing/run-command.js";
import { json } from "../../testing/test-layers.js";

const columns = resolvedTask.columns.map((column) => ({
  ...column,
  icon: null,
}));
const duplicate = { ...columns[0], id: "c4", name: "Later" };

function server({ old = false, unique = false } = {}) {
  const projectColumns = unique ? columns : [...columns, duplicate];
  return (path: string, query: URLSearchParams) => {
    if (path === "/api/project") return json([resolvedTask.project]);
    if (path === "/api/column/p1") return json(projectColumns);
    if (path === "/api/column/c1") return json(columns[0]);
    if (path === "/api/task/tasks/p1") {
      const page = Number(query.get("page") ?? 1);
      return json({
        data: {
          columns: projectColumns
            .filter((column) => column.slug === "to-do")
            .map((column) => ({
              slug: "to-do",
              id: "to-do",
              columnId: old ? undefined : column.id,
              tasks: [{ id: `${column.id}-task-${page}` }],
            })),
        },
        pagination: { total: unique ? 2 : 4, totalPages: 2 },
      });
    }
    return json({ ...resolvedTask.task, userId: "u1", position: 1 });
  };
}

const remove = ["column", "delete", "c1", "--yes", "--move-tasks-to", "c2"];

it.each([
  { old: false, unique: false },
  { old: true, unique: true },
])(
  "moves only the selected column's tasks on all pages (%o)",
  async (options) => {
    const { result, requests, stdout } = await runCommand(
      remove,
      server(options),
    );
    expect(result).toMatchObject({ _tag: "Success" });
    expect(requests.filter(({ method }) => method !== "GET")).toEqual([
      {
        method: "PUT",
        path: "/api/task/status/c1-task-1",
        body: { status: "in-progress" },
      },
      {
        method: "PUT",
        path: "/api/task/status/c1-task-2",
        body: { status: "in-progress" },
      },
      { method: "DELETE", path: "/api/column/c1", body: undefined },
    ]);
    expect(JSON.parse(stdout)).toMatchObject({ movedTasks: 2 });
  },
);

it.each([
  { source: "c1", destination: "c2", old: true },
  { source: "to-do", destination: "c2", old: false },
  { source: "c1", destination: "c4", old: false },
])(
  "refuses ambiguous moves from $source to $destination before writing (legacy=$old)",
  async ({ source, destination, old }) => {
    const { result, requests } = await runCommand(
      ["column", "delete", source, "--yes", "--move-tasks-to", destination],
      server({ old }),
    );
    expect(Result.isFailure(result) && result.failure).toMatchObject({
      _tag: "InvalidArgument",
    });
    expect(requests.every(({ method }) => method === "GET")).toBe(true);
  },
);

it.each([
  { old: false, count: 2 },
  { old: true, count: null },
])(
  "counts each duplicate slug independently when column ids are available (%o)",
  async ({ old, count }) => {
    const { result, stdout } = await runCommand(
      ["column", "list"],
      server({ old }),
    );
    expect(result).toMatchObject({ _tag: "Success" });
    expect(JSON.parse(stdout)).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ id: "c1", taskCount: count }),
        expect.objectContaining({ id: "c4", taskCount: count }),
      ]),
    );
  },
);
