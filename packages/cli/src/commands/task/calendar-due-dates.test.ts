import * as NodeServices from "@effect/platform-node/NodeServices";
import { Effect, Layer, Option } from "effect";
import { expect, it } from "vite-plus/test";
import { KaneoApiLayer } from "../../api/kaneo-api.js";
import { resolvedTask } from "../../task-view/test-task-view.js";
import {
  captureOutput,
  fakeHttpClient,
  json,
  memoryConfigStore,
  type RecordedRequest,
  testSession,
} from "../../testing/test-layers.js";
import { runTaskBulk } from "./bulk.js";
import { runTaskCreate } from "./create.js";
import { runTaskEdit } from "./edit.js";
import { runTaskList } from "./list.js";

const existing = {
  dueDate: "2026-10-07T10:00:00.000Z",
  dueDateTimeZone: "Pacific/Kiritimati",
};

function setup() {
  const requests: RecordedRequest[] = [];
  const output = captureOutput();
  const task = { ...resolvedTask.task, ...existing, userId: null, position: 0 };
  const http = fakeHttpClient(({ url }) => {
    switch (new URL(url).pathname) {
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
  }, requests);
  const layer = KaneoApiLayer.pipe(
    Layer.provideMerge(
      Layer.mergeAll(
        http,
        testSession(),
        memoryConfigStore().layer,
        output.layer,
        NodeServices.layer,
      ),
    ),
  );
  return { requests, output, layer };
}

const none = Option.none<never>();
const edit = {
  task: "t12",
  title: none,
  description: none,
  priority: none,
  addLabel: [],
  removeLabel: [],
  start: none,
  due: none,
};
const bulk = {
  tasks: ["t12"],
  status: none,
  priority: none,
  assignee: none,
  unassign: false,
  addLabel: none,
  removeLabel: none,
  delete: false,
  yes: false,
};

it("sends a calendar day with the local zone when creating, editing or bulk editing", async () => {
  const { requests, output, layer } = setup();
  const due = Option.some("2026-10-08");
  await Effect.runPromise(
    Effect.gen(function* () {
      yield* runTaskCreate({
        title: Option.some("Test"),
        project: none,
        description: none,
        priority: "low",
        status: none,
        assignee: none,
        due,
        start: none,
        label: [],
        parent: none,
      });
      yield* runTaskEdit({ ...edit, due });
      yield* runTaskBulk({ ...bulk, due });
    }).pipe(Effect.provide(layer)),
  );
  const dueDate = new Date(2026, 9, 8).toISOString();
  const dueDateTimeZone = Intl.DateTimeFormat().resolvedOptions().timeZone;
  expect(
    requests.filter(({ method }) => method !== "GET").map(({ body }) => body),
  ).toMatchObject([
    { dueDate, dueDateTimeZone },
    { dueDate, dueDateTimeZone },
    { operation: "updateDueDate", value: dueDate, dueDateTimeZone },
  ]);
  expect(JSON.parse(output.stdout[0]!)).toMatchObject(existing);
  expect(JSON.parse(output.stdout[1]!)).toMatchObject(existing);
});

it("clears the due date without sending a stale time zone", async () => {
  const { requests, layer } = setup();
  const due = Option.some("none");
  await Effect.runPromise(
    Effect.gen(function* () {
      yield* runTaskEdit({ ...edit, due });
      yield* runTaskBulk({ ...bulk, due });
    }).pipe(Effect.provide(layer)),
  );
  expect(
    requests.filter(({ method }) => method !== "GET").map(({ body }) => body),
  ).toEqual([
    {},
    { taskIds: ["t12"], operation: "updateDueDate", value: null },
  ]);
});

it("preserves the stored due date and zone when editing only the start date", async () => {
  const { requests, layer } = setup();
  await Effect.runPromise(
    runTaskEdit({ ...edit, start: Option.some("2026-10-02") }).pipe(
      Effect.provide(layer),
    ),
  );
  expect(requests.find(({ method }) => method === "PUT")?.body).toMatchObject(
    existing,
  );
});

it("adds the viewer's time zone only to due filters and due sorting, preserving ISO bounds", async () => {
  const { requests, output, layer } = setup();
  const list = {
    project: none,
    status: none,
    priority: none,
    assignee: none,
    mine: false,
    label: [],
    open: false,
    sort: none,
    order: none,
    dueBefore: none,
    dueAfter: none,
    all: false,
    limit: 50,
  };
  const day = Option.some("2026-10-08");
  await Effect.runPromise(
    Effect.gen(function* () {
      yield* runTaskList(list);
      yield* runTaskList({ ...list, dueAfter: day });
      yield* runTaskList({ ...list, dueBefore: day });
      yield* runTaskList({ ...list, sort: Option.some("due" as const) });
    }).pipe(Effect.provide(layer)),
  );
  const queries = requests
    .map(({ url }) => new URL(url))
    .filter(({ pathname }) => pathname === "/api/task/tasks/p1")
    .map(({ searchParams }) => Object.fromEntries(searchParams));
  const zone = Intl.DateTimeFormat().resolvedOptions().timeZone;
  expect(queries.map((query) => query.dueDateFilterTimeZone)).toEqual([
    undefined,
    zone,
    zone,
    zone,
  ]);
  expect(queries[1]?.dueAfter).toBe(new Date(2026, 9, 8).toISOString());
  expect(queries[2]?.dueBefore).toBe(
    new Date(2026, 9, 8, 23, 59, 59, 999).toISOString(),
  );
  expect(JSON.parse(output.stdout[0]!)).toMatchObject([existing]);
});
