import { expect, it } from "vite-plus/test";
import { resolvedTask } from "../../task-view/test-task-view.js";
import { runCommand } from "../../testing/run-command.js";
import { json } from "../../testing/test-layers.js";

const existing = {
  dueDate: "2026-10-07T10:00:00.000Z",
  dueDateTimeZone: "Pacific/Kiritimati",
};
const zone = Intl.DateTimeFormat().resolvedOptions().timeZone;
const midnight = new Date(2026, 9, 8).toISOString();

function respond(path: string) {
  const task = { ...resolvedTask.task, ...existing, userId: null, position: 0 };
  switch (path) {
    case "/api/project":
      return json([resolvedTask.project]);
    case "/api/project/p1":
      return json(resolvedTask.project);
    case "/api/column/p1":
      return json(resolvedTask.columns);
    case "/api/label/task/t12":
      return json([]);
    case "/api/task/p1":
    case "/api/task/t12":
    case "/api/task/due-date/t12":
      return json(task);
    case "/api/task/bulk":
      return json({ success: true, updatedCount: 1 });
    case "/api/task/tasks/p1":
      return json({
        data: {
          ...resolvedTask.project,
          columns: [{ ...resolvedTask.columns[0], tasks: [task] }],
        },
        pagination: { total: 1, page: 1, totalPages: 1 },
      });
    default:
      return json({}, 404);
  }
}

it.each(["create", "edit", "bulk"])(
  "sends a calendar day with the local zone for task %s",
  async (command) => {
    const target = command === "create" ? "Test" : "t12";
    const { result, requests, stdout } = await runCommand(
      ["task", command, target, "--due", "2026-10-08"],
      respond,
    );
    expect(result).toMatchObject({ _tag: "Success" });
    const change =
      command === "bulk"
        ? { operation: "updateDueDate", value: midnight }
        : { dueDate: midnight };
    expect(requests.filter(({ method }) => method !== "GET")).toMatchObject([
      { body: { ...change, dueDateTimeZone: zone } },
    ]);
    if (command !== "bulk") expect(JSON.parse(stdout)).toMatchObject(existing);
  },
);

it.each([
  { command: "edit", method: "PUT", path: "/api/task/due-date/t12", body: {} },
  {
    command: "bulk",
    method: "PATCH",
    path: "/api/task/bulk",
    body: { taskIds: ["t12"], operation: "updateDueDate", value: null },
  },
])(
  "clears the due date without a stale zone for task $command",
  async ({ command, method, path, body }) => {
    const { result, requests } = await runCommand(
      ["task", command, "t12", "--due", "none"],
      respond,
    );
    expect(result).toMatchObject({ _tag: "Success" });
    expect(requests.filter((request) => request.method !== "GET")).toEqual([
      { method, path, body },
    ]);
  },
);

it("leaves the stored calendar selection untouched when editing only the start date", async () => {
  const { result, requests, stdout } = await runCommand(
    ["task", "edit", "t12", "--start", "2026-10-02"],
    respond,
  );
  expect(result).toMatchObject({ _tag: "Success" });
  expect(requests.filter(({ method }) => method !== "GET")).toEqual([
    {
      method: "PATCH",
      path: "/api/task/t12",
      body: { startDate: new Date(2026, 9, 2, 12).toISOString() },
    },
  ]);
  expect(JSON.parse(stdout)).toMatchObject(existing);
});

it.each([
  { args: [], expected: {} },
  { args: ["--due-after", "2026-10-08"], expected: { dueAfter: midnight } },
  {
    args: ["--due-before", "2026-10-08"],
    expected: {
      dueBefore: new Date(2026, 9, 8, 23, 59, 59, 999).toISOString(),
    },
  },
  { args: ["--sort", "due"], expected: { sortBy: "dueDate" } },
])(
  "adds the viewer's time zone only for due filters and sorting ($args)",
  async ({ args, expected }) => {
    const queries: Record<string, string>[] = [];
    const { result, stdout } = await runCommand(
      ["task", "list", ...args],
      (path, query) => {
        if (path === "/api/task/tasks/p1")
          queries.push(Object.fromEntries(query));
        return respond(path);
      },
    );
    expect(result).toMatchObject({ _tag: "Success" });
    expect(queries).toMatchObject([expected]);
    expect(queries[0]?.dueDateFilterTimeZone).toBe(
      args.length ? zone : undefined,
    );
    expect(JSON.parse(stdout)).toMatchObject([existing]);
  },
);
