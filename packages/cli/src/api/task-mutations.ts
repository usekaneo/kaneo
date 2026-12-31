import { Effect, Result, Schema } from "effect";
import {
  documentedOperations,
  operationKey,
} from "../doctor/compare-operations.js";
import type { ApiFailure } from "../errors/errors.js";
import { calendarDueDate } from "../tasks/due-date.js";
import type { Priority } from "../tasks/priority.js";
import { KaneoApi } from "./kaneo-api.js";
import { TaskDetail, type TaskRecurrence } from "./schemas.js";

const NullableString = Schema.NullOr(Schema.String);

const CreatedTask = Schema.Struct({
  id: Schema.String,
  projectId: Schema.String,
  number: Schema.NullOr(Schema.Number),
  title: Schema.String,
  description: NullableString,
  status: Schema.String,
  priority: Schema.String,
  startDate: NullableString,
  dueDate: NullableString,
  dueDateTimeZone: Schema.optionalKey(NullableString),
  createdAt: Schema.String,
  userId: NullableString,
});

const UpdatedTask = Schema.Struct({ id: Schema.String });

export type CreateTaskBody = {
  readonly title: string;
  readonly description: string;
  readonly priority: Priority;
  readonly status: string;
  readonly userId?: string;
  readonly dueDate?: string;
  readonly dueDateTimeZone?: string;
  readonly startDate?: string;
};

function taskPath(route: string, id: string): string {
  return `/api/task/${route}/${encodeURIComponent(id)}`;
}

export const createTask = Effect.fnUntraced(function* (
  projectId: string,
  body: CreateTaskBody,
) {
  const api = yield* KaneoApi;
  return yield* api.request(
    "POST",
    `/api/task/${encodeURIComponent(projectId)}`,
    CreatedTask,
    {
      body,
    },
  );
});

type TaskPatch = {
  readonly title?: string;
  readonly description?: string;
  readonly priority?: Priority;
  readonly startDate?: string | null;
  readonly dueDate?: string | null;
};

// Kaneo 2.53 accepts only startDate in PATCH and rejects any other keys
// before writing. Never split the request after a different failure.
function rejectedByStartOnlySchema(
  error: ApiFailure,
  changes: TaskPatch,
): boolean {
  if (error._tag !== "InvalidRequest" || error.code !== "VALIDATION_ERROR")
    return false;
  if (changes.startDate === undefined) {
    return (
      error.message ===
      "startDate: Invalid input: expected string, received undefined"
    );
  }
  const keys = Object.keys(changes).filter((key) => key !== "startDate");
  if (keys.length === 0) return false;
  const names = keys.map((key) => `"${key}"`).join(", ");
  return (
    error.message ===
    `request: Unrecognized ${keys.length === 1 ? "key" : "keys"}: ${names}`
  );
}

const LegacyTask = Schema.Struct({
  ...TaskDetail.fields,
  position: Schema.NullOr(Schema.Number),
  userId: NullableString,
});

const lacksTaskPatch = Effect.fnUntraced(function* (error: ApiFailure) {
  if (
    error._tag !== "NotFound" ||
    error.code !== "NOT_FOUND" ||
    error.message !== "Not found"
  )
    return false;
  const api = yield* KaneoApi;
  const operations = yield* api
    .request("GET", "/api/openapi", Schema.Unknown, { raw: true })
    .pipe(
      Effect.map(documentedOperations),
      Effect.orElseSucceed(() => undefined),
    );
  if (!operations) return false;
  const path = "/api/task/{id}";
  return (
    operations.has(operationKey("PUT", path)) &&
    !operations.has(operationKey("PATCH", path))
  );
});

// Kaneo 2.52 has no field-specific start date operation. Refresh before PUT
// and omit the description unless supplied so the server keeps its current text.
const replaceLegacyTask = Effect.fnUntraced(function* (
  path: string,
  changes: TaskPatch,
) {
  const api = yield* KaneoApi;
  const current = yield* api.request("GET", path, LegacyTask, {
    query: { view: "detail" },
    raw: true,
  });
  const task = { ...current, ...changes };
  yield* api.request("PUT", path, UpdatedTask, {
    body: {
      title: task.title,
      description: changes.description,
      status: task.status,
      priority: task.priority || "no-priority",
      projectId: task.projectId,
      position: task.position ?? 0,
      userId: task.userId ?? undefined,
      startDate: task.startDate ?? undefined,
      dueDate: task.dueDate ?? undefined,
      dueDateTimeZone:
        changes.dueDate === undefined
          ? (current.dueDateTimeZone ?? undefined)
          : undefined,
    },
  });
});

export const editTask = Effect.fnUntraced(function* (
  current: TaskDetail,
  changes: TaskPatch,
) {
  const api = yield* KaneoApi;
  const { id, dueDate: currentDueDate } = current;
  const { title, description, priority, startDate, dueDate } = changes;
  const path = `/api/task/${encodeURIComponent(id)}`;
  let dueBody: Pick<CreateTaskBody, "dueDate" | "dueDateTimeZone"> = dueDate
    ? calendarDueDate(dueDate)
    : {};
  if (startDate !== undefined || Object.keys(changes).length > 1) {
    const body = { ...changes, ...dueBody };
    const patch = yield* Effect.result(
      api.request("PATCH", path, UpdatedTask, { body }),
    );
    if (Result.isSuccess(patch)) return;
    if (yield* lacksTaskPatch(patch.failure)) {
      if (startDate !== undefined)
        return yield* replaceLegacyTask(path, changes);
    } else if (!rejectedByStartOnlySchema(patch.failure, body)) {
      return yield* patch.failure;
    }
    // Older servers store an instant. Keep local noon unless a later start
    // on the selected day would make the intermediate range invalid.
    if (dueDate) {
      const start = startDate === undefined ? current.startDate : startDate;
      dueBody = {
        dueDate:
          start && Date.parse(start) > Date.parse(dueDate) ? start : dueDate,
      };
    }
  }
  const start =
    startDate === undefined
      ? Effect.void
      : api.request("PATCH", path, UpdatedTask, { body: { startDate } });
  const due =
    dueDate === undefined
      ? Effect.void
      : api.request("PUT", taskPath("due-date", id), UpdatedTask, {
          body: dueBody,
        });
  if (
    startDate &&
    currentDueDate &&
    Date.parse(startDate) > Date.parse(currentDueDate)
  ) {
    yield* due;
    yield* start;
  } else {
    yield* start;
    yield* due;
  }
  if (title !== undefined) {
    yield* api.request("PUT", taskPath("title", id), UpdatedTask, {
      body: { title },
    });
  }
  if (description !== undefined) yield* updateTaskDescription(id, description);
  if (priority !== undefined) {
    yield* api.request("PUT", taskPath("priority", id), UpdatedTask, {
      body: { priority },
    });
  }
});

export const updateTaskDescription = Effect.fnUntraced(function* (
  id: string,
  description: string,
) {
  const api = yield* KaneoApi;
  return yield* api.request("PUT", taskPath("description", id), UpdatedTask, {
    body: { description },
  });
});

export const updateTaskRecurrence = Effect.fnUntraced(function* (
  id: string,
  recurrence: TaskRecurrence | null,
) {
  const api = yield* KaneoApi;
  return yield* api.request("PUT", taskPath("recurrence", id), UpdatedTask, {
    body: { recurrence },
  });
});

export const deleteTask = Effect.fnUntraced(function* (id: string) {
  const api = yield* KaneoApi;
  return yield* api.request(
    "DELETE",
    `/api/task/${encodeURIComponent(id)}`,
    UpdatedTask,
  );
});
