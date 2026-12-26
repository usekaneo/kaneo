import { Effect, Schema } from "effect";
import { InvalidArgument } from "../errors/errors.js";
import { KaneoApi } from "./kaneo-api.js";

const NullableString = Schema.NullOr(Schema.String);

export const ColumnDetail = Schema.Struct({
  id: Schema.String,
  projectId: Schema.String,
  name: Schema.String,
  slug: Schema.String,
  position: Schema.Number,
  icon: NullableString,
  color: NullableString,
  isFinal: Schema.Boolean,
});
export type ColumnDetail = typeof ColumnDetail.Type;

const ColumnDetailList = Schema.Array(ColumnDetail);

const BoardCount = Schema.Struct({
  pagination: Schema.Struct({ total: Schema.Number }),
});

const ColumnTaskPage = Schema.Struct({
  data: Schema.Struct({
    columns: Schema.Array(
      Schema.Struct({
        columnId: Schema.optionalKey(Schema.String),
        slug: Schema.String,
        tasks: Schema.Array(Schema.Struct({ id: Schema.String })),
      }),
    ),
  }),
  pagination: Schema.Struct({ totalPages: Schema.Number }),
});

export type CreateColumnBody = {
  readonly name: string;
  readonly icon?: string;
  readonly color?: string;
  readonly isFinal?: boolean;
};

export type UpdateColumnBody = {
  readonly name?: string;
  readonly icon?: string | null;
  readonly color?: string | null;
  readonly isFinal?: boolean;
};

const TASK_PAGE_SIZE = 100;

export const listColumnDetails = Effect.fnUntraced(function* (
  projectId: string,
) {
  const api = yield* KaneoApi;
  return yield* api.request(
    "GET",
    `/api/column/${encodeURIComponent(projectId)}`,
    ColumnDetailList,
  );
});

// Status writes take a slug. Planned and archived are also virtual statuses.
export function hasUniqueStatus(
  column: ColumnDetail,
  columns: readonly ColumnDetail[],
): boolean {
  return (
    column.slug !== "planned" &&
    column.slug !== "archived" &&
    !columns.some(
      (other) => other.id !== column.id && other.slug === column.slug,
    )
  );
}

export const listColumnTaskIds = Effect.fnUntraced(function* (
  selected: ColumnDetail,
  columns: readonly ColumnDetail[],
) {
  const api = yield* KaneoApi;
  const unique = hasUniqueStatus(selected, columns);
  const ids = new Set<string>();
  let page = 1;
  let totalPages = 1;
  while (page <= totalPages) {
    const response = yield* api.request(
      "GET",
      `/api/task/tasks/${encodeURIComponent(selected.projectId)}`,
      ColumnTaskPage,
      { query: { status: selected.slug, limit: TASK_PAGE_SIZE, page } },
    );
    const matching = response.data.columns.filter(
      (column) => column.slug === selected.slug,
    );
    for (const column of matching) {
      if (column.tasks.length === 0) continue;
      if (column.columnId === undefined) {
        if (!unique || matching.length > 1) {
          return yield* new InvalidArgument({
            message: `The server did not identify which ${selected.slug} column contains these tasks.`,
            hint: "Move the tasks from the board before deleting the column.",
          });
        }
      } else if (column.columnId !== selected.id) continue;
      for (const task of column.tasks) ids.add(task.id);
    }
    totalPages = response.pagination.totalPages;
    page += 1;
  }
  return [...ids];
});

export const countColumnTasks = Effect.fnUntraced(function* (
  column: ColumnDetail,
  columns: readonly ColumnDetail[],
) {
  if (!hasUniqueStatus(column, columns)) {
    return yield* listColumnTaskIds(column, columns).pipe(
      Effect.map((ids) => ids.length),
      Effect.catchTag("InvalidArgument", () => Effect.succeed(null)),
    );
  }
  const api = yield* KaneoApi;
  const page = yield* api.request(
    "GET",
    `/api/task/tasks/${encodeURIComponent(column.projectId)}`,
    BoardCount,
    { query: { status: column.slug, limit: 1 } },
  );
  return page.pagination.total;
});

export const createColumn = Effect.fnUntraced(function* (
  projectId: string,
  body: CreateColumnBody,
) {
  const api = yield* KaneoApi;
  return yield* api.request(
    "POST",
    `/api/column/${encodeURIComponent(projectId)}`,
    ColumnDetail,
    { body },
  );
});

export const updateColumn = Effect.fnUntraced(function* (
  id: string,
  body: UpdateColumnBody,
) {
  const api = yield* KaneoApi;
  return yield* api.request(
    "PUT",
    `/api/column/${encodeURIComponent(id)}`,
    ColumnDetail,
    { body },
  );
});

export const reorderColumns = Effect.fnUntraced(function* (
  projectId: string,
  columns: ReadonlyArray<{ readonly id: string; readonly position: number }>,
) {
  const api = yield* KaneoApi;
  return yield* api.request(
    "PUT",
    `/api/column/reorder/${encodeURIComponent(projectId)}`,
    ColumnDetailList,
    { body: { columns } },
  );
});

export const deleteColumn = Effect.fnUntraced(function* (id: string) {
  const api = yield* KaneoApi;
  return yield* api.request(
    "DELETE",
    `/api/column/${encodeURIComponent(id)}`,
    ColumnDetail,
  );
});
