import { expect, it } from "vite-plus/test";
import { resolvedTask } from "../../task-view/test-task-view.js";
import { runCommand } from "../../testing/run-command.js";
import { json } from "../../testing/test-layers.js";

function respond(path: string) {
  if (path === "/api/project/p1") return json(resolvedTask.project);
  if (path === "/api/column/p1") return json(resolvedTask.columns);
  if (path === "/api/label/task/t12") return json([]);
  return json({ ...resolvedTask.task, userId: "u1", position: 1 });
}

it("moves both dates earlier in a single edit without replacing unrelated fields", async () => {
  const { result, requests } = await runCommand(
    ["task", "edit", "t12", "--start", "2026-03-01", "--due", "2026-03-04"],
    respond,
  );
  expect(result).toMatchObject({ _tag: "Success" });
  expect(requests.filter(({ method }) => method !== "GET")).toEqual([
    {
      method: "PATCH",
      path: "/api/task/t12",
      body: {
        startDate: new Date(2026, 2, 1, 12).toISOString(),
        dueDate: new Date(2026, 2, 4).toISOString(),
        dueDateTimeZone: Intl.DateTimeFormat().resolvedOptions().timeZone,
      },
    },
  ]);
});

it("rejects a start after an exact same-day deadline before writing the title", async () => {
  const { result, requests } = await runCommand(
    ["task", "edit", "t12", "--title", "New", "--start", "2026-03-01"],
    (path, _, method) =>
      method === "GET" && path === "/api/task/t12"
        ? json({
            ...resolvedTask.task,
            startDate: null,
            dueDate: new Date(2026, 2, 1).toISOString(),
          })
        : respond(path),
  );
  expect(result).toMatchObject({ _tag: "Failure" });
  expect(requests.filter(({ method }) => method !== "GET")).toEqual([]);
});

const lateStart = new Date(2026, 2, 1, 23).toISOString();
const dueAndTitle = [
  "task",
  "edit",
  "t12",
  "--title",
  "New",
  "--due",
  "2026-03-01",
];

it("sets a calendar deadline on a late start's day in one patch", async () => {
  const { result, requests } = await runCommand(
    dueAndTitle,
    (path, _, method) =>
      method === "GET" && path === "/api/task/t12"
        ? json({ ...resolvedTask.task, startDate: lateStart, dueDate: null })
        : respond(path),
  );
  expect(result).toMatchObject({ _tag: "Success" });
  expect(requests.filter(({ method }) => method !== "GET")).toEqual([
    {
      method: "PATCH",
      path: "/api/task/t12",
      body: {
        title: "New",
        dueDate: new Date(2026, 2, 1).toISOString(),
        dueDateTimeZone: Intl.DateTimeFormat().resolvedOptions().timeZone,
      },
    },
  ]);
});

it("clears dates explicitly and updates other supplied fields in the same request", async () => {
  const { result, requests } = await runCommand(
    [
      "task",
      "edit",
      "t12",
      "--title",
      " New ",
      "--description",
      "Details",
      "--priority",
      "low",
      "--start",
      "none",
      "--due",
      "none",
    ],
    respond,
  );
  expect(result).toMatchObject({ _tag: "Success" });
  expect(requests.filter(({ method }) => method !== "GET")).toEqual([
    {
      method: "PATCH",
      path: "/api/task/t12",
      body: {
        title: "New",
        description: "Details",
        priority: "low",
        startDate: null,
        dueDate: null,
      },
    },
  ]);
});

it.each([
  {
    start: "2026-03-01",
    due: "2026-03-04",
    currentDue: new Date(2026, 2, 1).toISOString(),
    first: "/api/task/due-date/t12",
    second: "/api/task/t12",
  },
  {
    start: "2026-03-01",
    due: "2026-03-04",
    first: "/api/task/t12",
    second: "/api/task/due-date/t12",
  },
  {
    start: "2026-12-01",
    due: "2026-12-04",
    first: "/api/task/due-date/t12",
    second: "/api/task/t12",
  },
])(
  "keeps the intermediate dates valid on a start-only PATCH server ($start, $first)",
  async ({ start, due, first, second, currentDue }) => {
    let rejected = false;
    const { result, requests } = await runCommand(
      ["task", "edit", "t12", "--start", start, "--due", due],
      (path, _, method) => {
        if (currentDue && method === "GET" && path === "/api/task/t12") {
          return json({
            ...resolvedTask.task,
            startDate: null,
            dueDate: currentDue,
          });
        }
        if (!rejected && method === "PATCH") {
          rejected = true;
          return json(
            {
              code: "VALIDATION_ERROR",
              message:
                'request: Unrecognized keys: "dueDate", "dueDateTimeZone"',
            },
            400,
          );
        }
        return respond(path);
      },
    );
    expect(result).toMatchObject({ _tag: "Success" });
    expect(
      requests.filter(({ method }) => method !== "GET").map(({ path }) => path),
    ).toEqual(["/api/task/t12", first, second]);
  },
);

it.each([400, 403, 409, 500])(
  "does not split edits after an unrelated HTTP %s error",
  async (status) => {
    const { result, requests } = await runCommand(
      ["task", "edit", "t12", "--title", "New", "--priority", "high"],
      (path, _, method) =>
        method === "PATCH"
          ? json({ message: "Edit failed" }, status)
          : respond(path),
    );
    expect(result).toMatchObject({ _tag: "Failure" });
    expect(requests.filter(({ method }) => method !== "GET")).toHaveLength(1);
  },
);

it("uses the field route for a single edit and omits the body date when clearing it", async () => {
  const { result, requests } = await runCommand(
    ["task", "edit", "t12", "--due", "none"],
    respond,
  );
  expect(result).toMatchObject({ _tag: "Success" });
  expect(requests.filter(({ method }) => method !== "GET")).toEqual([
    { method: "PUT", path: "/api/task/due-date/t12", body: {} },
  ]);
});

it("does not send an empty task patch for a label-only edit", async () => {
  const label = {
    id: "l1",
    taskId: "t12",
    name: "Bug",
    color: "red",
    workspaceId: "ws_1",
  };
  const { result, requests } = await runCommand(
    ["task", "edit", "t12", "--remove-label", "Bug"],
    (path) => {
      if (path === "/api/label/task/t12") return json([label]);
      if (path === "/api/label/l1/task") return json(label);
      return respond(path);
    },
  );
  expect(result).toMatchObject({ _tag: "Success" });
  expect(requests.filter(({ method }) => method !== "GET")).toEqual([
    { method: "DELETE", path: "/api/label/l1/task", body: undefined },
  ]);
});

const missingRoute = { code: "NOT_FOUND", message: "Not found" };

function server252(path: string, _: URLSearchParams, method: string) {
  if (method === "PATCH") return json(missingRoute, 404);
  if (path === "/api/openapi")
    return json({
      paths: {
        "/task/{id}": { get: {}, put: {} },
        "/task/bulk": { patch: {} },
      },
    });
  return respond(path);
}

function server253(path: string, _: URLSearchParams, method: string) {
  if (method !== "PATCH") return respond(path);
  return json(
    {
      code: "VALIDATION_ERROR",
      message: "startDate: Invalid input: expected string, received undefined",
    },
    400,
  );
}

it.each([server252, server253])(
  "writes a valid same-day deadline before the title on %s",
  async (server) => {
    const { result, requests } = await runCommand(
      dueAndTitle,
      (path, query, method) =>
        method === "GET" && path === "/api/task/t12"
          ? json({ ...resolvedTask.task, startDate: lateStart, dueDate: null })
          : server(path, query, method),
    );
    expect(result).toMatchObject({ _tag: "Success" });
    expect(requests.filter(({ method }) => method === "PUT")).toEqual([
      {
        method: "PUT",
        path: "/api/task/due-date/t12",
        body: { dueDate: lateStart },
      },
      { method: "PUT", path: "/api/task/title/t12", body: { title: "New" } },
    ]);
  },
);

it.each([server252, server253])(
  "leaves the title alone if the date write fails on %s",
  async (server) => {
    const { result, requests } = await runCommand(
      dueAndTitle,
      (path, query, method) => {
        if (method === "GET" && path === "/api/task/t12") {
          return json({
            ...resolvedTask.task,
            startDate: lateStart,
            dueDate: null,
          });
        }
        if (path === "/api/task/due-date/t12")
          return json({ message: "The start date changed" }, 400);
        return server(path, query, method);
      },
    );
    expect(result).toMatchObject({ _tag: "Failure" });
    expect(requests.filter(({ method }) => method === "PUT")).toHaveLength(1);
    expect(requests.at(-1)?.path).toBe("/api/task/due-date/t12");
  },
);

it.each([server252, server253])(
  "uses individual field endpoints when %s rejects a multi-field patch",
  async (server) => {
    const { result, requests } = await runCommand(
      ["task", "edit", "t12", "--title", "New", "--priority", "high"],
      server,
    );
    expect(result).toMatchObject({ _tag: "Success" });
    expect(requests.filter(({ method }) => method === "PUT")).toEqual([
      { method: "PUT", path: "/api/task/title/t12", body: { title: "New" } },
      {
        method: "PUT",
        path: "/api/task/priority/t12",
        body: { priority: "high" },
      },
    ]);
  },
);

it.each([
  {
    args: ["--start", "2026-03-01"],
    dates: {
      startDate: new Date(2026, 2, 1, 12).toISOString(),
      dueDate: "2026-05-04T12:00:00Z",
    },
  },
  { args: ["--start", "none", "--due", "none"], dates: {} },
])(
  "preserves fresh task fields when 2.52 requires a full PUT for $args",
  async ({ args, dates }) => {
    let reads = 0;
    const { result, requests } = await runCommand(
      ["task", "edit", "t12", ...args],
      (path, query, method) => {
        if (method === "GET" && path === "/api/task/t12" && ++reads > 1) {
          return json({
            ...resolvedTask.task,
            title: "Edited elsewhere",
            priority: "medium",
            status: "done",
            position: 17,
            userId: "u2",
            dueDate: "2026-05-04T12:00:00Z",
          });
        }
        return server252(path, query, method);
      },
    );
    expect(result).toMatchObject({ _tag: "Success" });
    expect(requests.filter(({ method }) => method === "PUT")).toEqual([
      {
        method: "PUT",
        path: "/api/task/t12",
        body: {
          title: "Edited elsewhere",
          priority: "medium",
          status: "done",
          position: 17,
          userId: "u2",
          projectId: "p1",
          ...dates,
        },
      },
    ]);
  },
);

it.each([
  { code: "NOT_FOUND", message: "Task not found" },
  { code: "OTHER", message: "Not found" },
])(
  "does not retry a task-level 404 or unrelated missing resource ($message)",
  async (body) => {
    const { result, requests } = await runCommand(
      ["task", "edit", "t12", "--start", "none"],
      (path, query, method) =>
        method === "PATCH" ? json(body, 404) : server252(path, query, method),
    );
    expect(result).toMatchObject({ _tag: "Failure" });
    expect(requests.at(-1)?.method).toBe("PATCH");
  },
);

it.each([
  { paths: { "/api/task/{id}": { patch: {}, put: {} } } },
  { paths: {} },
])(
  "requires proof of a PUT-only task route after a generic 404 (%o)",
  async (document) => {
    const { result, requests } = await runCommand(
      ["task", "edit", "t12", "--start", "none"],
      (path, query, method) =>
        path === "/api/openapi"
          ? json(document)
          : server252(path, query, method),
    );
    expect(result).toMatchObject({ _tag: "Failure" });
    expect(requests.some(({ method }) => method === "PUT")).toBe(false);
  },
);

it("does not split a failed legacy write into more requests", async () => {
  const { result, requests } = await runCommand(
    ["task", "edit", "t12", "--start", "none", "--title", "New"],
    (path, query, method) =>
      method === "PUT"
        ? json({ message: "Task changed projects" }, 409)
        : server252(path, query, method),
  );
  expect(result).toMatchObject({ _tag: "Failure" });
  expect(
    requests.filter(({ method }) => method === "PUT").map(({ path }) => path),
  ).toEqual(["/api/task/t12"]);
});
